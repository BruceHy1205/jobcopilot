# 批量岗位筛选：技术方案与开发计划

日期：2026-10-09
状态：**B0–B6 已实现**。语义再排是可选排序信号：没填 embedding 模型时整层跳过。公开职位列表只在用户粘贴 Greenhouse、Lever 或 Ashby 招聘页并确认后请求一次。

已落地的决定：

- 批量筛选与单岗深度准备并列，见 PRD §5.9。
- 规则层只排序；只有用户声明的硬条件、且 JD 明确冲突时才进入「条件冲突」。
- 细看复用 `diagnoseJobFit`，每批最多 N 次（默认 5，上限 20）。
- 评估集在 `evals/screening/`，每份档案 20 条 JD（6 想投 / 8 不投 / 6 可以看看）。想投岗位的硬条件误杀必须为 0，召回率@5 不得低于 5/6，且每条想投都排在仍会细看的「不投」之前。
- 「检索增强问答」和 RAG 走词表同义词，不靠 embedding。地点词表覆盖常见城市；认不出的地点保持未知。
依据：[`PRD.md`](./PRD.md)、[`ARCHITECTURE.md`](./ARCHITECTURE.md)、当前 `main` 的实现

本文档不给时间估算，只给任务序列、依赖关系和验收标准（与 [`DEVELOPMENT-PLAN.md`](./DEVELOPMENT-PLAN.md) 一致）。

---

## 0. 背景与要改的决策

现行 PRD 把产品核心定为「单岗位深度准备」，批量粗筛降到二期，并规定批量「必须用 embedding + 规则实现，不得逐个调用 LLM」（PRD §5.7、§7.4）。

本提案把批量筛选提为核心能力，因此会改动两条既有决策：

| 现行条款 | 改为 | 原因 |
|---|---|---|
| PRD §5.7 / §9：批量粗筛属二期 | 批量筛选与单岗深度准备并列为核心循环 | 产品方向调整 |
| PRD §7.4：批量禁止逐岗位调 LLM | 规则排序 + **有上限的** LLM 细筛：每批最多 N 个岗位走现有差距诊断 | 纯规则 / embedding 的判断质量不足以替代诊断；成本靠上限 N 控制，而不是靠禁止 |

单岗深度准备（改写、面试预测、突击清单、模拟面试）不变，作为批量筛选的下游：用户在批量结果里选定一个岗位，再进入深度准备。

---

## 1. 目标与非目标

### 目标

1. 用户收集一批 JD（目标规模：一批几十个，存量上限 200），产品给出**分组排序**和**可解释的理由**。
2. 规则层零模型成本，**没有 API Key 也能用**（与现有演示模式一致）。
3. LLM 只用于排在最前面的 N 个岗位，N 由用户设定，花费上限确定、事先可知。
4. **不悄悄丢掉好岗位**：只有用户明确声明的硬条件、且 JD 明确冲突时才淘汰；其余一律只影响排序，且每个岗位都可以手动送去细看。

### 非目标（沿用 PRD §5.8 / §6.1，不因批量而放宽）

- 不自动翻页、不后台扫描、不预取详情、不调站点内部接口。
- 用户粘贴 Greenhouse、Lever 或 Ashby 的公司招聘页并确认后，可以请求该平台公开文档化的职位列表（一次最多 50 条）。不读 LinkedIn，不抓 Boss 直聘、拉勾、猎聘。
- 不自动投递。
- 不向用户展示数字匹配分。内部排序键不得出现在 UI、导出和日志里。
- JD 中的实体**不进入**改写白名单（`ValidationContext` 只含 profile，批量不改变这一点）。

---

## 2. 总体流程

```
收件箱（用户逐条提交 / 用户确认后的 Greenhouse、Lever、Ashby 公开列表）
  │
  ├─ 预处理（纯函数）：去重 → 段落切分 → 事实抽取 → JD 质量判定
  │
  ├─ 硬条件：只看用户声明的约束；仅「明确冲突」淘汰，「未知」放行
  │
  ├─ 排序（纯函数）：方向匹配 → 要求覆盖 → 年限 → 加分项覆盖 → JD 质量
  │      └─ 可选信号：逐条 embedding，只补同义说法；没配 embedding 模型则跳过
  │
  ├─ 细筛：排序前 N 个调用现有 diagnoseJobFit（四档 + 证据校验）
  │
  └─ 用户选定一个 → 现有单岗深度准备流程（复用已算好的 JobFit）
```

各层的分工：

| 层 | 能否淘汰 | 成本 | 失败时的行为 |
|---|---|---|---|
| 预处理 | 只合并重复项 | 零 | 抽不到就是「未知」，不报错 |
| 硬条件 | 能，仅限明确冲突 | 零 | 抽取不确定一律「未知」并放行 |
| 排序 | 不能 | 零（embedding 除外） | 信号缺失时该项按「未知」排序，不惩罚 |
| 细筛 | 不淘汰，给出四档 | N 次诊断调用 | 失败的岗位保持「未细看」，可重试 |

---

## 3. 数据模型

新增 `packages/core/src/types/screening.ts`。全部用 zod 定义，与现有类型风格一致。

```ts
/** 从 JD 文本按标题切出的段落。行级，保留在 description 中的位置。 */
interface JdLine { text: string; charRange: [number, number] }
interface JdSections {
  required: JdLine[];        // 任职要求 / Requirements / Qualifications
  preferred: JdLine[];       // 加分项 / Nice to have / Preferred / Bonus
  responsibilities: JdLine[];// 岗位职责 / Responsibilities
  other: JdLine[];           // 公司介绍、福利等
  /** 没识别出任何标题时为 'unheaded'：全部行进 other，排序时降低置信度。 */
  structure: 'headed' | 'unheaded';
}

/** 规则抽取的 JD 事实。每一项都带原文证据，抽不到就是 unknown。 */
interface JdFacts {
  workMode: { value: 'remote' | 'hybrid' | 'onsite' | 'unknown'; evidence?: JdLine };
  locations: { raw: string; normalized: string }[];
  salary?: { min?: number; max?: number; currency: 'CNY' | 'USD' | 'EUR' | 'GBP' | 'other';
             period: 'year'; months?: number; raw: string };
  yearsRequired?: { min: number; raw: string };
  visa: { value: 'sponsors' | 'no_sponsorship' | 'unknown'; evidence?: JdLine };
}

type HardStatus = 'pass' | 'unknown' | 'conflict';
interface HardCheck {
  constraint: 'location' | 'remote' | 'salary' | 'visa';
  status: HardStatus;
  jdEvidence?: string;   // 冲突时必须有
  profileValue?: string;
}

interface RankSignals {
  role: 'match' | 'adjacent' | 'mismatch' | 'unknown';
  required: { covered: Entity[]; missing: Entity[]; band: 'all' | 'most' | 'some' | 'none' | 'unknown' };
  preferred: { covered: Entity[]; missing: Entity[] };
  years: 'ok' | 'below' | 'unknown';
  quality: 'ok' | 'thin';
}

type ScreeningBucket =
  | 'conflict'      // 硬条件明确冲突（用户可覆盖）
  | 'prioritize'    // 规则层优先细看
  | 'maybe'
  | 'unlikely'
  | 'unclear';      // JD 信息不足

interface ScreeningCandidate {
  id: string;
  posting: JobPosting;
  sources: ('paste' | 'selection' | 'extract' | 'ats_board')[];
  dedupKey: string;
  addedAt: string;
  sections: JdSections;
  facts: JdFacts;
  hard: HardCheck[];
  signals: RankSignals;
  bucket: ScreeningBucket;
  reasons: string[];          // 人话理由，UI 直接展示
  userOverride?: 'force_review' | 'dismissed';
  fit?: JobFit;               // 细筛结果，复用现有类型
  fitError?: string;
}
```

**档案侧的改动：**

- `CareerProfile.constraints` 已在 schema 中，但当前**没有编辑入口，也没有任何代码读取它**。B3 在 `ProfileEditor` 里补上。
- `visaSponsorship` 的语义定为「我需要签证担保」，在 schema 注释里写明。
- 新增可选的 `constraints.salaryCurrency`，避免把人民币和美元直接比较。

**`ScreeningCandidate` 不进入 `ValidationContext`**，这一点由类型保证：`validateRewrite` 只接受 `CareerProfile`。

---

## 4. 各环节设计

### 4.1 收件箱与输入

当前三条 JD 入口都是「替换当前岗位」。批量模式下改为**追加到收件箱**：

| 入口 | 现状 | 批量模式 |
|---|---|---|
| 粘贴 | `JobInput` → `toPosting` | 「加入批量」按钮；保存后输入框清空，可以连续添加 |
| 选区右键「添加为职位描述」 | 写入 `local:pendingSelectionJd`，侧边栏接收 | 侧边栏处于批量视图时追加到收件箱，否则行为不变 |
| 「从当前页提取」 | `extract-page` 按需注入 | 同上；LinkedIn 照旧拦截 |
| 公开 ATS 职位列表 | 无 | 用户粘贴公司招聘页后拉取，一次最多 50 条 |

去重（`screening/dedup.ts`）：

- 键：规范化后的公司名 + 职位名（大小写、空白、全半角、常见后缀如「有限公司」「Inc.」）。
- 键相同且正文 shingle Jaccard ≥ 0.9 时合并，`sources` 取并集，保留较长的正文。
- 键相同但正文差异大（同名不同岗）不合并。

存储：`chrome.storage.local` 当前配额是 10 MB。单个 JD 加分析结果约 5–20 KB，200 条以内足够。超出上限时提示用户清理已处理的岗位，不自动删除。

### 4.2 段落切分（`screening/sections.ts`）

这是让规则层「知道哪些是要求」的关键，不调用模型。

- 按行扫描，识别标题行：中文「任职要求 / 岗位要求 / 任职资格 / 加分项 / 优先条件 / 岗位职责 / 工作内容 / 公司介绍 / 福利待遇」，英文「Requirements / Qualifications / What you'll need / Nice to have / Preferred / Bonus / Responsibilities / What you'll do / About us / Benefits」。标题词表放在数据文件里，便于积累。
- 行内修饰覆盖段落归属：包含「更佳 / 优先 / 加分 / plus / preferred / nice to have / a bonus」的行，即使在要求段内也归入 `preferred`；包含「无需 / 不要求 / not required」的行整体丢弃。
- 识别不到任何标题时，`structure = 'unheaded'`，所有行进 `other`，排序时 `required.band = 'unknown'`。

`DEMO_POSTING_TEXT` 里的「了解 Spark 数据管道更佳」应被切到 `preferred`，这是第一条测试用例。

### 4.3 事实抽取（`screening/facts/*.ts`）

每个解析器独立、纯函数、表驱动测试。原则：**宁可判未知，不可判错**。

| 事实 | 必须覆盖的写法 | 判为未知的情况 |
|---|---|---|
| 薪资 | `25-40K·14薪`、`2-3万/月`、`年薪50-80万`、`$150,000 - $180,000`、`$150k–$180k`、`$70/hr`、`€60.000` | 面议、只写一个模糊词、币种不明 |
| 工作方式 | remote / hybrid / onsite / 远程 / 混合办公 / 坐班 / 驻场 | 同时出现矛盾表述 |
| 地点 | 城市名 + 简单别名表（北京/Beijing、SF/San Francisco Bay Area） | 只写「全国」「多地」 |
| 年限 | `3年以上`、`3-5年`、`5+ years`、`at least 3 years` | 「经验丰富」等无数字表述 |
| 签证 | `visa sponsorship available`、`unable to sponsor`、`must be authorized to work` | 未提及（绝大多数情况） |

`JobPosting` 已有 `location`、`salaryRange` 字段：有值时优先解析它们，没有再扫描正文。

薪资统一折算为年包、保留币种，**不做汇率换算**；币种与用户设置不同时判未知。

### 4.4 硬条件（`screening/constraints.ts`）

只检查用户在档案里**明确填写**的约束；没填的约束不参与。

| 约束 | 判为冲突的唯一条件 |
|---|---|
| `remoteOnly` | `workMode` 明确为 onsite 或 hybrid，且有原文证据 |
| `locations` | JD 地点明确、全部不在用户列表里，且 `workMode` 不是 remote |
| `minSalary` | 币种一致，且 JD 薪资**上限**低于用户最低要求 |
| `visaSponsorship` | JD 明确写了不提供担保 |

- 冲突项进入 `conflict` 分组，**显示原文证据**，用户可以一键「仍然细看」。
- 任何一项抽取不确定，就是 `unknown` 并放行。宁可多看，不可误杀。

### 4.5 排序（`screening/rank.ts`）

**用分档字典序，不用加权求和。** 加权分数难以解释，也容易被人当成「匹配度」展示出去；字典序的每一级都能直接写成一句理由。

比较顺序：

1. **方向**：JD 标题对 `targetRoles`。用职位族词表（前端 / 后端 / 数据工程 / 算法 / AI 应用 / 移动端 / 测试 / 产品 / 设计 / 运营……，中英别名）。只有当标题明确属于另一个职位族、且与目标没有任何重叠时，才判 `mismatch`；判断不了就是 `unknown`，排在 `adjacent` 之后、`mismatch` 之前。
2. **要求覆盖**：只取 `required` 段的 `tech` 实体（复用 `extractEntities` 与现有同义归一），与 `profileTextCorpus` 求交集。按覆盖比例分档：all / most（≥ 2/3）/ some / none。**要求段的技术实体少于 2 个时判 `unknown`**：这类 JD 多是非技术岗，词表在这里没有区分力，不能假装有。
3. **年限**：JD 最低年限对档案经历时长（合并重叠区间）。差距超过 1 年才判 `below`。JD 普遍夸大年限要求，这一项只影响排序。
4. **加分项覆盖**：命中数，只用于同档内的先后。
5. **JD 质量**：正文过短、只有公司介绍、要求段为空时判 `thin`，进入 `unclear` 分组，不浪费细筛预算。

分组规则：

| 分组 | 条件 |
|---|---|
| `conflict` | 任一硬条件冲突（且用户未覆盖） |
| `unclear` | `quality = thin` |
| `unlikely` | 方向 `mismatch`，或要求覆盖 `none` |
| `prioritize` | 方向 `match` / `adjacent`，且要求覆盖 all / most 或 `unknown` |
| `maybe` | 其余 |

**理由文案**用计数，不用百分比，也不出现「分」字，例如：「任职要求里的 5 项技术你有 3 项，缺 Kubernetes、Go」。现有的 `NUMERIC_SCORE_RE` 断言扩展到批量视图的全部文案。

### 4.6 逐条 embedding（B5，可选）

只用于补词表没收录的同义说法，**只作为排序信号，不能淘汰，也不改变分组**。封闭别名（如「检索增强问答」和 RAG）仍走词表。

- 粒度：有标题的任职要求每一行，对简历的每条经历 / bullet，取最大相似度。不做整份简历对整份 JD 的余弦相似度。
- 端口：`ModelProvider.embed?`。`ByokProvider` 在用户填写了 embedding 模型名时调用 OpenAI 兼容的 embeddings 接口。演示模式、托管模式、以及没填模型名时整层跳过，不报错。
- 缓存：按文本哈希把向量留在侧边栏内存里。命中数写回收件箱，并记下当时的 `profile.version`；档案一改，旧命中数作废。
- 不在扩展内打包本地模型。
- 评估：`evals/screening/semantic-recall.test.ts` 用一份固定向量替身证明，同一批岗位在打开这层之后，想投的那份会进入前 5，关闭时进不去。替身不是线上模型；线上效果取决于用户自己填的 embedding 模型。

### 4.7 LLM 细筛（`apps/ext/src/features/screening/useScreening.ts`）

- 直接复用 `diagnoseJobFit`，**prompt 不改**，保证批量和单岗给出的判断标准一致。证据校验 `pruneUngroundedEvidence` 照常执行。
- 队列：按排序取前 N 个（默认 5，用户可在设置里调），外加用户手动标记「仍然细看」的岗位。并发 2，可整体取消（`AbortSignal`）。
- 缓存键：`(profile.version, posting 内容哈希, promptVersion)`。档案没变就不重复调用。
- 失败处理：`quota_exhausted` / `invalid_credentials` 立即停止整批，已完成的保留；`rate_limited` / `timeout` 退避后重试一次，仍失败就标「未细看」。
- 生命周期：沿用 ARCHITECTURE §7.3。调用在侧边栏发起；关闭面板会中断，队列状态已落盘，重开后显示「上次未完成，继续？」，不做后台静默执行。
- 演示模式（没有 Key）：细筛改用 `demoJobFit`，结果标注 `demo-stub`，与单岗一致。
- 选定岗位进入深度准备时，把已算好的 `fit` 写入 `activeAnalysis`，不重复诊断。

### 4.8 公开 ATS 职位列表（B6）

Greenhouse、Lever、Ashby 都提供公开文档化的职位列表，本来就是给公司放在自己的网站上用的。用户粘贴公司招聘页并确认后，扩展把地址换成对应的公开列表接口，请求一次，最多取 50 条，映射成 `JobPosting` 后走同一套去重。

- 不翻页，不后台刷新，不读用户粘贴的那个网页本身。
- 认不出的地址（包括 LinkedIn）直接拒绝，不会发请求。
- 权限用现有的 optional host permission，只在用户点「拉取」时向那个 API 域名申请。
- 国内招聘平台没有对应的公开来源，仍然只能逐条提交。

这三个接口是平台公开文档里的职位列表，不是站点内部接口。没有逐条核对完整条款；不想用这个入口的人可以不点。

### 4.9 成本模型

一批的模型花费上限：

```
N × (system prompt + 档案 + 单个 JD 的输入 token，加上 JobFit 的输出 token)
```

- N 是用户设定的上限，与收件箱里有多少岗位无关。
- 诊断 prompt 的拼接顺序是「固定 system → 档案 → JD」（见 `gap-diagnosis.v1.ts` 的 `buildUser`）。同一批里前两段完全相同，DeepSeek、OpenAI 等供应商会自动缓存重复前缀，命中部分按折扣计费。**这个顺序要写进 prompt 注释作为约束**，以后改 prompt 不能把 JD 挪到档案前面。
- `ByokProvider` 已返回 `usage`。批量完成后展示本批的实际 token 用量，让用户对花费有直接感知。
- 托管版：每次细筛扣一次诊断额度，与单岗诊断相同。

---

## 5. 代码布局

```
packages/core/src/
  types/screening.ts           §3 的类型
  screening/
    sections.ts                段落切分 + 行内修饰
    headings.ts                标题词表（数据）
    facts/salary.ts            薪资
    facts/work-mode.ts         工作方式与地点
    facts/years.ts             年限
    facts/visa.ts              签证
    roles.ts                   职位族词表 + 方向判定
    dedup.ts                   去重
    constraints.ts             硬条件
    rank.ts                    信号、分组、排序、理由文案
    ats.ts                     公开职位列表的地址解析与响应映射
    semantic.ts                行级相似度，只产出排序用的命中数
    screen.ts                  组合入口：screenCandidates(profile, postings)
    index.ts
  ports/provider.ts            B5：可选 embed()

apps/ext/src/
  storage/screening.ts         收件箱与队列状态
  features/screening/
    ScreeningPanel.tsx         分组列表、理由、覆盖操作
    useScreening.ts            细筛队列、取消、恢复、语义再排、公开列表导入
    import-ats.ts              用户确认后才请求公开列表
  features/options/ProfileEditor.tsx   约束编辑
apps/ext/entrypoints/sidepanel/App.tsx 顶层切换「批量筛选 / 单岗准备」

evals/screening/               §6 的评估集与召回率脚本
```

`screening/` 下全部是纯函数，遵守 `core` 不得引用浏览器 API 的 lint 约束，可在纯 Node 下测试。

---

## 6. 评估：衡量误杀

规则层的风险不是「花钱」，而是**在没人发现的情况下长期把好岗位排到后面**。所以评估集要先于排序逻辑定型。

**评估集** `evals/screening/`：

- 至少 3 份档案（技术岗、转型、非技术岗各一）。
- 每份档案配 20–30 份真实 JD（脱敏），覆盖：有 / 无段落标题、中英文、各种薪资写法、远程 / 混合 / 现场、明显不对口、同岗重复投放。
- 人工标注：每份 JD 标「想投 / 可以看看 / 不投」，以及硬条件的真实冲突情况。

**指标**（全部不调模型，进默认测试）：

| 指标 | 含义 | 门槛 |
|---|---|---|
| 硬条件误杀数 | 标为「想投」却被判 `conflict` 的数量 | **必须为 0** |
| 召回率@N | 标为「想投」的岗位中，排进前 N 的比例 | B2 首次测量后定基线，此后不得回退 |
| 解析器准确率 | 薪资、年限、工作方式与标注一致的比例 | 判错（而非判未知）的数量必须为 0 |
| 无分数文案 | 批量视图全部文案不匹配 `NUMERIC_SCORE_RE` | 必须通过 |

召回率不预设目标值，因为它取决于真实 JD 的分布，先测出基线，再以它约束后续改动。

---

## 7. 开发计划

### B0 决策与文档（编码前）

- [x] 确认 §0 的两条 PRD 修订：批量提为核心循环；§7.4 改为「规则排序 + 上限 N 的 LLM 细筛」
- [x] 决定是否采纳公开 ATS 职位列表（§4.8）；采纳则改写 PRD §6.1 第 2 条并核对各平台条款
- [x] 更新 PRD §1 定位与 §2 竞品格局：逐岗匹配已有 Teal、Jobscan 等产品，差异点要重新表述（证据校验、不打分、诚实的「未知」、深度准备的下游）

**验收：** PRD 修订合入；B6 状态明确为「做」或「删除」。

### B1 JD 结构化（core，纯函数）

- [x] `types/screening.ts`
- [x] `sections.ts` + `headings.ts`：标题识别、行内修饰、`unheaded` 降级
- [x] `facts/*`：§4.3 表中每种写法至少一条用例，外加「应判未知」的反例
- [x] `dedup.ts`

**验收：** 表驱动测试覆盖 §4.3 全部写法；`DEMO_POSTING_TEXT` 的「更佳」行被切到 `preferred`；所有「应判未知」的用例都判为未知，没有一条判错。

### B2 硬条件与排序（core，纯函数）+ 评估集

- [x] `evals/screening/` 评估集与标注（§6），**先于排序逻辑定型**
- [x] `constraints.ts`：只检查已声明的约束，冲突必须带证据
- [x] `roles.ts`：职位族词表与方向判定
- [x] `rank.ts`：字典序、分组、理由文案
- [x] `screen.ts` 组合入口
- [x] 评估脚本：输出硬条件误杀数、召回率@N、解析器准确率

**验收：** 硬条件误杀数为 0；召回率@N 基线写入评估文档；无分数文案断言通过；非技术岗档案的 `required.band` 为 `unknown` 而不是 `none`。

### B3 档案约束与收件箱（ext）

- [x] `ProfileEditor`：地点、仅远程、最低薪资 + 币种、需要签证担保
- [x] `storage/screening.ts`：收件箱（上限 200）、队列状态、覆盖标记
- [x] 三条现有入口在批量视图下追加到收件箱；单岗视图下行为不变
- [x] 数据导出与一键清除覆盖收件箱

**验收：** 不填任何约束时，没有岗位进入 `conflict`；右键选区在两种视图下的行为分别正确；导出 / 清除包含收件箱数据。

### B4 批量视图与细筛队列（ext）

- [x] `ScreeningPanel`：分组列表、理由、原文证据、「仍然细看」与「不看了」
- [x] `useScreening`：上限 N、并发 2、取消、缓存键、错误分级、断点恢复
- [x] 细筛结果展示四档与 headline；选定后进入深度准备并复用 `fit`
- [x] 本批 token 用量展示
- [x] `gap-diagnosis` prompt 注释写明「档案必须在 JD 之前」的缓存约束
- [x] 演示模式走 `demoJobFit`

**验收：**

- 没有 API Key 时，整个批量流程（含演示细筛）可以走通。
- 细筛中途关闭侧边栏，重开后可以继续，已完成的结果不丢。
- `quota_exhausted` 时整批停止，提示清楚，已完成的结果保留。
- 同一档案版本下重复点击细筛，不会重复调用模型。
- 拿自己真实求职时收集的一批 JD 走一遍：排在前 N 的是不是自己确实想投的？被排到后面的岗位里，有没有自己想投的？后者有一个就要回到 B2 查原因。

### B5 逐条 embedding

- [x] `ModelProvider.embed?` 与 `ByokProvider` 实现（仅当用户填写了 embedding 模型名）
- [x] 行级最大相似度信号；向量按文本哈希留在内存，命中数随档案版本失效
- [x] 评估集对比：同一批岗位，关闭时想投的那份不在前 5，打开后进入前 5，且分组不变

**验收：** 召回率@N 有可测提升。提升用固定向量替身测得，因为线上模型是用户自己的，测试不能依赖它。没填模型名时行为与原来一致。

### B6 公开 ATS 职位列表

- [x] Greenhouse / Lever / Ashby 列表接口适配，数据映射到 `JobPosting`
- [x] 按平台申请 optional host permission，仅在用户点拉取时请求
- [x] fixture 回归测试（脱敏的接口响应）

**验收：** 输入一个公司招聘页地址，岗位进入收件箱并完成去重；除用户主动触发外，不产生任何网络请求。认不出的地址不会发请求。

---

## 8. 风险

| 风险 | 影响 | 应对 |
|---|---|---|
| 逐条提交太麻烦，用户凑不出「一批」 | 批量功能没人用 | B0 决定 ATS 列表来源；B3 把连续添加做顺；B4 用真实求职检验 |
| 规则误排，好岗位沉底 | 用户错过机会且不自知 | 只有硬条件能淘汰；评估集召回率门槛；每个岗位都可手动细看 |
| 中文 JD、非技术岗词表覆盖差 | 排序在这些场景下没有区分力 | 覆盖不足时明确判 `unknown`，不伪装成「不匹配」；词表按真实 JD 逐步积累 |
| 内部排序被理解或展示成「匹配分」 | 违反 PRD 的「不打分」 | 字典序 + 分组；文案断言；排序键不进 UI / 导出 / 日志 |
| 用户把 N 调得很大 | 花费超出预期 | 设置页标明「每批最多调用 N 次诊断」，并展示上一批的实际用量 |
| 与竞品的逐岗匹配功能同质化 | 差异化变弱 | B0 重写定位：证据校验、诚实的「未知」、深度准备作为下游 |
