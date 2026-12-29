# 架构设计

日期：2026-09-13
依据：[`PRD.md`](./PRD.md)、[`OPEN-SOURCE-STRATEGY.md`](./OPEN-SOURCE-STRATEGY.md)
开发任务分解见 [`DEVELOPMENT-PLAN.md`](./DEVELOPMENT-PLAN.md)

本文档解决 PRD 中"要做但没说怎么做"的部分。其中 §3（实体校验）和 §4（Prompt 评估）是全产品最关键的两个技术设计 —— 前者决定产品可信度，后者决定能否持续迭代而不盲改。

---

## 1. 分层与依赖方向

依赖必须**严格单向**，否则 monorepo 会退化成一团互相引用的代码。

```
                 ┌──────────┐
                 │   core   │  纯 TypeScript：类型、校验、状态机、纯函数
                 └────┬─────┘  ← 不依赖任何其他包
        ┌─────────────┼─────────────┐
   ┌────▼────┐   ┌────▼────┐   ┌────▼────┐
   │adapters │   │ prompts │   │  (ui)   │
   └────┬────┘   └────┬────┘   └────┬────┘
        └─────────────┼─────────────┘
                 ┌────▼─────┐        ┌──────────┐
                 │   ext    │        │  server  │→ core(types), prompts
                 └──────────┘        └──────────┘
```

**`core` 的硬性约束（违反会导致无法测试和无法在服务端复用）：**

- 不引用 `browser.*` / `chrome.*` / `document` / `window`
- 不发起网络请求（只定义 Provider 接口，不实现）
- 不读写存储（只定义 Repository 接口）
- 结果：`core` 可在 Node 中直接单元测试，无需模拟浏览器环境

`ui` 组件包在阶段 0 阶段先放在 `ext` 内，等阶段 1 抽出。**不要过早分包。**

---

## 2. 数据模型

放在 `core/types`。全部用 zod 定义（schema 即类型，同时用于 LLM 结构化输出校验，一份定义两处用）。

### 2.1 职业档案

```ts
type ExperienceId = string;   // nanoid

interface Experience {
  id: ExperienceId;
  company: string;
  role: string;
  period: { start: string; end: string | 'present' };
  /** 用户简历原文，逐字保留，永不被 AI 改写 */
  originalText: string;
  /** 从 originalText 抽取，每项必须能在原文中定位 */
  bullets: { id: string; text: string; charRange: [number, number] }[];
}

interface SkillClaim {
  name: string;
  /** 必填。无来源的技能不允许存在（PRD §4.1） */
  sourceRefs: ExperienceId[];
  /** 用户自评，AI 不写 */
  selfRated?: 'familiar' | 'proficient' | 'expert';
}

interface CareerProfile {
  version: number;
  targetRoles: string[];              // 用户填写，AI 不猜
  seniority: 'junior' | 'mid' | 'senior' | 'staff+';
  experiences: Experience[];
  skills: SkillClaim[];
  education: Education[];
  constraints: { minSalary?: number; locations?: string[]; remoteOnly?: boolean; visaSponsorship?: boolean };
  /** ask_user 的回答累积在这里，是实体白名单的合法扩展来源（见 §3.3） */
  confirmedFacts: ConfirmedFact[];
  /** 模拟面试反馈写回，形成跨会话记忆（PRD §5.5） */
  weakSpots: { topic: string; observedAt: string; note: string }[];
}

interface ConfirmedFact {
  id: string;
  question: string;        // 当初问用户的问题
  answer: string;          // 用户的回答原文
  relatedTo: ExperienceId;
  confirmedAt: string;
}
```

`confirmedFacts` 是关键设计：它让"缺事实时提问"这个机制形成闭环 —— 用户回答后，答案成为合法事实来源，后续改写可以使用其中的实体。**没有这个结构，`ask_user` 就是死路一条。**

### 2.2 职位与分析产物

```ts
interface JobPosting {
  id: string;
  title: string; company: string; location?: string;
  employmentType?: string; salaryRange?: string;
  /** 页面原始文本，所有引用溯源到此 */
  description: string;
  requirements: { text: string; charRange: [number, number] }[];
  sourceUrl?: string;
  extractedAt: string;
  extractionMethod: 'adapter' | 'fallback' | 'manual';
  adapterId?: string;
}
```

`JobFit` / `RewriteSuggestion` / `InterviewPrep` / `CramSheet` / `MockInterview` 直接采用 PRD §5 的定义，补充两个通用字段：

```ts
interface AnalysisMeta {
  profileVersion: number;   // 档案变更后旧结果标记为 stale
  jobPostingId: string;
  modelId: string;          // 复现问题必需
  promptVersion: string;    // 评估集回归必需
  generatedAt: string;
}
```

`promptVersion` 不是可选项 —— 没有它就无法回答"这个坏输出是哪版 prompt 产生的"。

---

## 3. 实体校验器（防造假的核心实现）

PRD §5.2 规定了四条机制但没说怎么实现。这是最关键的技术设计。

### 3.1 三道防线，而非一道

| 防线 | 手段 | 拦截什么 | 可靠性 |
|---|---|---|---|
| 1. 预防 | System prompt 明确禁止引入输入中不存在的专有名词与数字 | 大部分 | 中（模型会违反） |
| 2. 拦截 | **程序化实体校验**（本节） | prompt 漏掉的 | 高但非完美 |
| 3. 兜底 | **逐条 diff + 用户显式接受**，用户永远看得见原文 | 前两道漏掉的 | 最终保障 |

**必须三道都有。** 只做 prompt 约束等于没做（模型不可靠）；只做程序校验会有漏报（见 §3.4）；只做 UI 确认会让用户在疲劳时点过。

### 3.2 实体抽取：用规则，不用模型

不要用 LLM 或 NER 来抽实体。理由：这本质是**集合差集**问题，不需要语义理解；而用 LLM 校验 LLM 会引入同源错误，且增加一次调用的成本与延迟。

```ts
interface Entity { kind: EntityKind; raw: string; normalized: string }
type EntityKind = 'tech' | 'metric' | 'proper_noun' | 'version';
```

四类抽取规则，按可靠性排序：

1. **`metric`（数字指标）—— 最严格，零容忍。**
   匹配 `\d+(\.\d+)?\s*(%|x|倍|ms|s|QPS|万|k|K|M|亿)?`。
   数字是最危险的编造（"提升效率 30%"），且在面试中最容易被追问穿。
   **规则：proposed 中出现 original 里没有的数字 → 直接丢弃该建议，不给重试机会。**

2. **`tech`（技术栈词表）—— 主力防线。**
   维护一份技术名词词表（`core/entities/tech-lexicon.ts`），涵盖语言、框架、中间件、云服务、AI 术语。词表是**可长期积累的产品资产**，开源后社区可贡献。
   中文场景高度依赖此表（见 §3.4）。

3. **`proper_noun`（大写/驼峰模式）—— 英文场景的兜底。**
   匹配 `[A-Z][a-z]+[A-Z]\w*`（驼峰）、`[A-Z]{2,}`（缩写）、连续首字母大写词组。
   能捕获词表未覆盖的英文专有名词。

4. **`version`（版本号）**
   匹配 `v?\d+\.\d+(\.\d+)?`。

归一化（`normalized`）用于比较：小写、去空格与连字符、应用同义词表（`k8s` = `kubernetes`、`postgres` = `postgresql`）。**同义词表是必需的**，否则会把"用户写 K8s、AI 写 Kubernetes"误判为编造。

### 3.3 校验流程

```ts
function validateRewrite(s: RewriteSuggestion, ctx: ValidationContext): ValidationResult
```

```
① 锚点校验
   s.original 必须在 profile 中逐字存在（精确匹配，不做模糊）
   失败 → DISCARD

② 白名单构建
   allowed = entities(s.original)
           ∪ entities(整份 CareerProfile)      // 允许跨条目引用已有技能
           ∪ entities(confirmedFacts 的 answer) // 用户已确认的补充事实
   注意：JD 的实体【不进入】白名单
   —— 这是最容易犯的错。JD 要求 Kubernetes 不代表用户会 Kubernetes，
      把 JD 实体加入白名单等于允许 AI 把 JD 要求直接写进用户简历。

③ 差集
   violations = entities(s.proposed) - allowed

④ 判定
   violations 含 metric        → DISCARD（零容忍）
   violations 非空（其他类）   → RETRY（最多 1 次，附违规实体反馈给模型）
   重试后仍非空                → DISCARD
   空                          → PASS
```

第 ② 步中"JD 实体不进白名单"是整个设计里最反直觉但最重要的一条。PRD §5.2 原文写的是 `原简历实体 ∪ JD实体中用户已确认具备的部分`，实现上应简化为：**只有走过 `ask_user` 并被用户回答的才算确认**，即通过 `confirmedFacts` 进入白名单，不要试图从 JD 侧推断"用户已确认"。

### 3.4 诚实记录已知局限

- **中文漏报风险高。** 中文技术名词没有大写标记，`proper_noun` 规则失效，只能靠词表。词表未覆盖的中文名词（如"向量检索引擎"）会漏过。缓解：中文 prompt 中加强约束，并依赖第三道防线（diff UI）。
- **语义级编造无法拦截。** "负责数据处理" → "主导设计了整套数据处理架构"，没有新实体，但夸大了职责。这类只能靠 diff UI 由用户判断。**不要声称能拦截这类问题。**
- **假阳性代价可接受。** 误判把一条建议丢弃，用户少看到一条建议；相比误放一条造假建议，这个方向的错误是正确的取舍。

这三条要写进 README 的能力边界说明，不要过度宣传防造假能力。

---

## 4. Prompt 管理与评估集

Prompt 类产品最大的工程风险：**改了 prompt 之后不知道有没有变差。** 必须在写第二版 prompt 之前就有评估机制。

### 4.1 Prompt 组织

```
packages/prompts-en/
  gap-diagnosis/
    v1.ts            导出 { version: 'gap-diagnosis@1', system, buildUser(input) }
  resume-rewrite/
  interview-prep/
  cram-sheet/
  mock-interview/
  index.ts           版本注册表
```

约定：**prompt 是纯函数**（输入 → 字符串），不做 IO，可在测试中直接调用。每次实质修改递增版本号并保留旧版（评估集需要对比）。

### 4.2 可程序化验证的性质断言

关键洞察：**因为我们的输出是结构化的且强制要求来源锚点，大部分质量属性可以自动验证，不需要人工评分。** 这是防造假设计的意外红利。

固定样本集 `evals/fixtures/`：N 组（简历, JD）对，覆盖强匹配 / 转型 / 明显不匹配 / JD 写得很烂 / 超长 JD 等场景。

对每个样本运行，断言：

| 断言 | 检查方式 |
|---|---|
| `JobFit.reasons.aligned[].evidence` 均可在简历中定位 | 字符串包含 |
| `RewriteSuggestion.original` 均逐字匹配简历 | 字符串包含 |
| 实体校验 DISCARD 率低于阈值 | 统计 |
| 存在 `severity=high & closable=false` 的 gap 时，`landmines` 非空 | 逻辑推导（PRD §5.3 硬要求） |
| 输出通过 zod schema | schema 解析 |
| `tier` 分档在同样本上 3 次运行内一致 | 重复运行 |
| 明显不匹配的样本不会被判为 `strong` | 分档合理性下界 |
| 不含"预计学习 X 小时"类时长承诺 | 正则（PRD §5.4 禁止） |
| 不含数字分数（如 `87/100`） | 正则（PRD §5.1 禁止） |

用 vitest 跑（WXT 内置支持）。这些断言构成 **prompt 回归测试**：改 prompt 后跑一遍，掉了就知道。

### 4.3 无法自动化的部分

"面试问题预测得准不准""突击清单有没有用"无法程序化判断。处理方式：

- 固定样本 + 人工打分，结果记录在 `evals/human-review.md`（含日期、prompt 版本、评分、具体问题）
- 频率低（只在准备发布或大改 prompt 时做），但必须留档
- **不要假装这部分能自动化。**

### 4.4 成本约束

评估集会真实调用模型。约定：默认只跑断言中不需要模型的部分（schema、正则）；需要调模型的完整评估用单独命令手动触发，不进 CI 默认流程。

批量筛选的规则层同样不调模型，召回率和硬条件误杀在 `evals/screening/`，进默认测试。设计见 [`BATCH-SCREENING.md`](./BATCH-SCREENING.md)。

---

## 5. 模型调用抽象（双路径）

`core` 定义接口，`ext` 提供两个实现。功能代码只依赖接口。

```ts
type ModelTier = 'fast' | 'deep';   // 对应 PRD §7.4 成本分层

interface ModelProvider {
  generateStructured<T>(opts: {
    schema: ZodType<T>;
    system: string; user: string;
    tier: ModelTier;
    signal?: AbortSignal;
  }): Promise<{ data: T; modelId: string; usage?: Usage }>;

  streamChat(opts: {
    messages: ChatMessage[]; tier: ModelTier; signal?: AbortSignal;
  }): AsyncIterable<string>;
}
```

| 实现 | 路径 | 说明 |
|---|---|---|
| `ByokProvider` | 扩展 → 模型供应商 | Vercel AI SDK，key 从 storage 读。MV3 的 SW/side panel 有 `host_permissions` 即可跨域，无 CORS 问题 |
| `HostedProvider` | 扩展 → 自有服务端 → 模型 | 带 session token；服务端做额度、计费、prompt 托管 |

`tier → 具体模型` 的映射是**配置**，不写死在功能代码里（PRD §7.4 硬性要求）。BYOK 下由用户在设置里选，托管下由服务端决定。

---

## 6. JD 提取架构

### 6.1 适配器 = 代码骨架 + 数据配置

远程只能下发数据（MV3 红线，PRD §7.1.1），所以适配器必须拆成两半：

```ts
/** 数据部分：可远程覆盖 */
interface AdapterConfig {
  id: string;
  version: number;
  urlPatterns: string[];
  selectors: {
    title: string[];        // 多个候选，按序尝试
    company: string[];
    description: string[];
    location?: string[];
    salary?: string[];
  };
}

/** 代码部分：随扩展包发布，绝不远程 */
interface SiteAdapter {
  id: string;
  matches(url: URL): boolean;
  extract(doc: Document, cfg: AdapterConfig): Partial<JobPosting> | null;
}
```

配置来源优先级：`远程配置（仅托管版，version 更高）` > `内置默认配置`。

### 6.2 降级链

```
① 匹配到适配器 → 按配置选择器提取
   ↓ 任一必需字段缺失
② 通用兜底：Readability 提取主体文本 → LLM 抽取结构化字段（tier: fast）
   ↓ 文本过短或 LLM 抽取失败
③ 引导用户手动粘贴
```

每一层失败都要记录 `extractionMethod` 与失败原因，用于统计各站点提取失败率（PRD §10 质量指标）。

**失败时的 UI 不能只说"分析失败"**，必须直接呈现粘贴框（PRD §7.2）。

### 6.3 回归测试

每个适配器保存真实页面 HTML fixture（`adapters/__fixtures__/<site>-<date>.html`，需脱敏），对 fixture 断言提取结果。网站改版时，用新抓的 HTML 替换 fixture 即可暴露失效。

注意 fixture 里不能包含任何真实个人信息或登录态。

---

## 7. 扩展运行时结构（MV3）

### 7.1 组件职责

| 组件 | 职责 | 明确不做 |
|---|---|---|
| **Side Panel**（主 UI） | 全部交互、发起模型调用、管理请求生命周期 | — |
| **Content Script**（按需注入） | 只读当前页面 DOM，返回文本/提取结果 | 不调模型、不存储、不发外部请求、不注入 UI |
| **Service Worker** | 消息路由、按需注入 CS、动态申请权限 | 不持有内存状态、不跑长任务 |
| **Options 页** | 设置：API Key、模型选择、数据导出与清除 | — |

### 7.2 关键决策：Content Script 按需注入

**不用 manifest 声明的 `content_scripts`，改用 `chrome.scripting.executeScript` 在用户点击后注入。**

三个理由，都是硬的：

1. 满足 PRD §6.1"只在用户主动点击后提取，绝不后台自动扫描"
2. 配合 **optional `host_permissions`**：安装时不索要任何站点权限，用户首次在某站点使用时才申请，显著提高商店审核通过率
3. 对目标页面影响最小 —— 这也是降低平台风控特征的技术手段

### 7.3 状态与长任务

SW 会被随时终止，所以：

- **全部持久状态放 `browser.storage.local`**，用 WXT 的类型安全 `storage` API。不用 `storage.sync`（见 §8 安全）。
- **模型调用在 Side Panel 发起**，不依赖 SW 存活。
- 进行中的任务把中间状态写入 storage，Side Panel 被关闭则任务中断，重开后可看到"上次未完成"并重试。**不追求"后台静默完成"** —— MV3 下做这件事复杂度极高，而收益很小（用户就在等结果）。
- 模拟面试的对话历史每轮落盘，避免误关面板丢失整场演练。

消息传递用 WXT messaging（类型安全），不手写 `chrome.runtime.onMessage` 的字符串协议。

---

## 8. 存储与安全

### 8.1 存储布局

```
storage.local:
  profile            CareerProfile
  settings           模型选择、语言、UI 偏好
  secrets            API Key（见下）
  jobs/<id>          JobPosting + 各分析产物
  screeningInbox     批量收件箱与细看队列（上限 200 份）
  interviews/<id>    模拟面试记录
  adapterConfigs     远程配置缓存（仅托管版）
```

### 8.2 硬性安全约束

1. **API Key 存 `storage.local`，绝不用 `storage.sync`** —— sync 会同步到用户的 Google 账号，超出必要范围且增加泄露面。
2. **简历原文与 API Key 绝不进入日志、Sentry 上报、崩溃报告。** Sentry 必须配 `beforeSend` 白名单式脱敏；默认策略是"除非明确允许，否则不上报任何字段值"。
3. **BYOK 路径下，简历内容不经过我们的任何服务器。** 这是隐私承诺，必须在架构上成立（而不是靠承诺）—— 因此 BYOK 时 prompt 也必须在客户端组装。
4. **Options 页必须提供一键彻底清除全部本地数据**（GDPR 与商店政策要求）。
5. 服务端（托管版）默认不持久化简历原文，仅作模型调用中转（PRD §6.3）。

---

## 9. 错误处理与降级

每类失败都必须有明确的用户可见行为。**不允许出现"分析失败"这种终点。**

| 失败 | 用户看到 |
|---|---|
| JD 提取失败 | 直接展示粘贴框，附"这个站点还没适配，帮我们反馈"链接 |
| 模型 API Key 无效 | 指向 Options 页对应设置项 |
| 模型超时 / 限流 | 可重试按钮 + 建议切换 tier |
| 结构化输出不符合 schema | 自动重试 1 次；再失败则展示原始文本输出并标注"格式异常" |
| 实体校验丢弃了全部建议 | 说明"这次没有可靠的改写建议"，并给出 `ask_user` 问题列表（这是有价值的输出，不是失败） |
| 额度耗尽（托管版） | 明确剩余额度与恢复时间 |

最后一行值得强调：**全部建议被丢弃时，`ask_user` 问题本身就是产品价值** —— 它告诉用户"你的简历缺少这些关键事实"，比给一条编造的建议好得多。

---

## 10. 测试策略

| 层 | 范围 | 工具 |
|---|---|---|
| 单元 | 实体抽取与校验（**覆盖率要求最高**）、锚点定位、归一化与同义词、状态机 | vitest |
| Fixture 回归 | 各站点适配器提取结果 | vitest + HTML fixture |
| Schema | 所有 LLM 输出的 zod 解析 | vitest |
| Prompt 评估 | §4.2 性质断言 | vitest，手动触发（调真实模型） |
| 人工 | 面试问题质量 | `evals/human-review.md` 留档 |

实体校验器是唯一"必须接近完全覆盖"的模块 —— 它是产品可信度的最后一道程序防线，且是纯函数，测试成本极低，没有理由不覆盖。

---

## 11. 与 PRD 的关系

本文档补充了 PRD 未展开的实现细节，未改变任何产品决策。两处对 PRD 的细化需要注意：

1. **PRD §5.2 的白名单定义在实现上收紧了**：JD 实体不进白名单，"用户已确认"只通过 `confirmedFacts` 体现（§3.3）。
2. **PRD §5.2 的"四条机制"在实现上重组为"三道防线"**（§3.1），内容等价，但明确了 prompt 约束与程序校验是不同层级、不可互相替代。
