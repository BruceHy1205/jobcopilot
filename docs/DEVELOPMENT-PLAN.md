# 开发计划

日期：2026-09-13
依据：[`PRD.md`](./PRD.md) §9 阶段划分、[`ARCHITECTURE.md`](./ARCHITECTURE.md)

**组织原则：垂直切片优先。** 每个里程碑都产出一个能端到端跑通的东西，而不是"先写完所有数据模型再写 UI"。因为最大的风险是 AI 输出质量，必须尽早看到真实输出。

本文档不给时间估算（对自主开发无意义），只给**任务序列、依赖关系和验收标准**。

批量筛选不在下面的阶段 0 清单里。它的方案和里程碑在 [`BATCH-SCREENING.md`](./BATCH-SCREENING.md)：B0–B6 已实现。公开职位列表只在用户确认后请求 Greenhouse、Lever 或 Ashby；语义再排是可选的，没填 embedding 模型就不会调用。

---

## 阶段 0a：自用原型（不开源）

目标：回答"这套 AI 能力到底有没有用"。允许最脏的实现。

### M0.1 项目骨架

- [x] `pnpm` workspace + WXT + React + TypeScript + Tailwind（侧边栏宽度下用自制 primitives，未引入 shadcn/ui）
- [x] Side Panel 能打开
- [x] Options 页能保存并读取（API Key + 简历）
- [x] vitest 能跑通
- [x] `core` 包建好，配好 `core` 不得引用 browser API 的 lint 约束

**验收：** `pnpm --filter @jc/ext dev` 加载扩展，侧边栏可打开。

**注意：** 从第一天就建 `core` 包并配好约束（用 eslint `no-restricted-globals` 限制 `chrome`/`browser`/`document`）。这个约束事后补极其痛苦，见 `ARCHITECTURE.md` §1。

---

### M0.2 第一个垂直切片：粘贴 JD → 差距诊断 ⭐

**这是全计划最重要的一步。** 目标是在最短路径内看到第一个真实的 AI 输出。

- [x] `core/types`：用 zod 定义 `CareerProfile`、`JobPosting`、`JobFit`
- [x] 简历录入（设置页粘贴 + 可选模型结构化；比计划中的硬编码常量更利于自用）
- [x] Side Panel：一个 textarea 粘贴 JD + 一个"诊断"按钮
- [x] `ByokProvider`：Vercel AI SDK，OpenAI 兼容接口
- [x] `prompts/gap-diagnosis/v1`
- [x] 渲染 `JobFit`：分档 + aligned/gaps/unknowns + 术语对齐

**刻意跳过：** 站点适配器。设置界面和简历解析提前做了，因为自用时每次改代码硬编码简历更慢。

**验收（这是真正的决策点）：** 拿 5 个真实 JD 跑一遍，问自己：

- 输出是不是只在换个说法复述 JD？
- `terminologyGaps`（术语对齐）有没有告诉你自己没注意到的东西？
- `unknowns` 是不是真的指出了 JD 里含糊的地方？
- 同一个 JD 跑三次，分档是否稳定？

**如果输出明显没用，停在这里改 prompt，不要往下做。** 这一步的沉没成本最低。

---

### M0.3 实体校验器（纯函数，先于改写功能）

必须先做校验器，再做改写功能 —— 否则你会先看到一堆编造的建议，然后再回头补校验。

- [x] `core/entities/extract.ts`：四类规则抽取（metric / tech / proper_noun / version）
- [x] `core/entities/lexicon.ts`：技术词表初版 + 归一化/同义词
- [x] `core/validation/rewrite.ts`：锚点校验 + 白名单构建 + 差集 + 判定
- [x] **单元测试覆盖到接近完全**，特别是：
  - metric 零容忍路径
  - **JD 实体不进白名单**（`ARCHITECTURE.md` §3.3，最容易写错的一条）
  - 同义词不误判
  - 中文场景的已知漏报（写成断言式的 known-limitation 测试）
  - 合法改写不被误杀（`false-positives.test.ts`）

**验收：** 手工构造的编造改写全部拦截；合法改写全部通过。见 `packages/core/src/validation/`。

**这是全项目唯一要求接近完全测试覆盖的模块。** 它是纯函数，测试成本极低，而它决定产品可信度。

---

### M0.4 简历改写建议 + diff UI

- [x] `prompts/resume-rewrite/v1`，system prompt 内含实体约束（第一道防线）
- [x] 接入 M0.3 校验器：DISCARD / RETRY / PASS 三条路径
- [x] diff UI：逐条展示 original vs proposed，接受/拒绝按钮
- [x] `ask_user` 类型的呈现：问题 + 输入框 → 写入 `confirmedFacts`
- [x] 接受后的结果可复制/导出

**验收：**
- 跑 5 个真实 JD，检查是否出现任何简历里没有的技术名词或数字
- 故意用一份含糊的简历（如"负责数据处理"），确认产出的是 `ask_user` 而不是编造
- 全部建议被丢弃时，UI 是否正确展示"没有可靠建议 + 这些问题需要你补充"

---

### M0.5 面试问题预测（含 landmines）

- [x] `prompts/interview-prep/v1`
- [x] `InterviewPrep` 类型与渲染，按轮次分组
- [x] **强制逻辑：`JobFit` 中 `severity=high & closable=false` 的 gap 必须全部出现在 `landmines`**（PRD §5.3），这一条写成程序断言而非依赖模型
- [x] `risk` 等级的视觉呈现

**验收：** 用一个你明显不匹配的 JD 测试，landmines 是否问出了你最怕被问的问题。这是最能判断产品价值的单点测试。

---

### M0.6 突击清单

- [x] `prompts/cram-sheet/v1`
- [x] `CramSheet` 渲染
- [x] 程序化检查：输出不含时长承诺（PRD §5.4 禁止"预计学习 4 小时"）

**验收：** `honestFallback` 是否真的可用 —— 你会不会真的在面试里那样说。

---

### M0.7 模拟面试 ⭐

第二个核心差异点，也是技术上最复杂的功能。

- [x] 对话状态机放 `core`（纯函数，可单测）
- [x] `streamChat` 流式渲染
- [x] 面试官 prompt 必须**会追问**（这是价值所在，不是一问一答）
- [x] 轮数上限（`MAX_INTERVIEWER_TURNS = 8`，PRD §7.4：这是全产品最贵的功能）
- [x] 过程中不给反馈，结束后一次性输出 `feedback`
- [x] `weakSpots` 写回 `CareerProfile`
- [x] 每轮对话落盘（误关面板不丢整场）
- [x] `landmine_drill` 模式

**验收：** 做一场完整的模拟面试，问自己：它有没有问出你没准备到的问题？追问是否像真人（而不是换个话题）？

---

### M0.8 页面提取（原 Boss直聘适配器）

**刻意放在主流程之后。** 手动粘贴已能跑通全部功能，适配器只省几次复制粘贴，不是核心价值。

- [x] `AdapterConfig`（数据）+ `resolveExtraction` 降级链（`ARCHITECTURE.md` §6）：匹配适配器 → 选择器 → 去导航正文 → 页面可见文本 → 过短则落到粘贴框
- [x] Boss直聘适配器作为**可选包**（`packages/adapter-zhipin`，不进默认扩展依赖；开源前再拆独立 Git 仓，见 `OPEN-SOURCE-STRATEGY.md` §6）
- [x] Content Script **按需注入**（`chrome.scripting.executeScript`，不用 manifest 声明）
- [x] optional `host_permissions` / `tabs` 动态申请
- [x] HTML fixture 回归测试（脱敏：Greenhouse / Lever / Indeed / Ashby / generic；zhipin fixture 在可选包内）
- [x] LinkedIn：提取前硬拒绝，不申请 host 权限、不注入脚本。右键选区「添加为职位描述」视为用户主动粘贴，允许。
- [x] Side Panel 可选「用模型整理标题和公司」（Content Script 禁止调模型）

**必须遵守 PRD §6.1：** 只在点击后提取、不调站内 API、不翻页、不注入页面浮层。

---

### M0.9 评估集

- [x] `evals/fixtures/`：5 组（简历, JD），覆盖强匹配 / 转型 / 明显不匹配 / JD 写得烂 / 超长 JD
- [x] `ARCHITECTURE.md` §4.2 的离线性质断言（schema、证据锚点、landmines、时长承诺、数字分数、改写原文必须出自简历）
- [x] 不需要调模型的断言进默认 `pnpm test`；需要调模型的用 `pnpm eval`（无 `EVAL_API_KEY` 则 skip）
- [x] `evals/human-review.md` 模板

**为什么现在做而不是更早：** 需要先有稳定的 prompt 才有评估的对象。但**必须在你第二次大改 prompt 之前完成**，否则后续就是盲改。

---

### 阶段 0a 出口判断

**通过标准（PRD §9，对自己诚实）：**

- 在真实投递中，你是否每次都会打开它？
- 模拟面试是否问出过你没准备到的问题？

**如果否 —— 到此为止，不要做 0b。** 此时沉没成本几乎为零，是最划算的止损点。真实的失败信号比继续投入更有价值。

---

## 阶段 0b：开源发布

仅在 0a 通过后进行。这一阶段全部是"给别人用"才需要的工作，对验证零贡献。

### M0b.1 工程化

- [x] 设置界面：API Key、模型供应商与 tier 映射（中/英文 prompt 可切换）
- [x] 多供应商适配（DeepSeek / 通义 / Kimi / OpenRouter / Ollama，同一条 OpenAI 兼容路径）
- [x] 全链路错误处理与降级提示：提取失败→粘贴框、LinkedIn 拒读、Key 无效、实体校验全丢弃、schema 自动重试一次、超时/取消、失败动作可重试
- [x] Options 页：数据导出（不含 API Key / 托管 token）+ 一键彻底清除
- [x] 错误监控骨架：`sanitizeTelemetry` 白名单；无 DSN 时不发网络、不打包 Sentry SDK

### M0b.2 适配器插件化与仓库拆分

- [x] 适配器改为可插拔注册（用户 JSON 在前，generic 始终最后）
- [x] **Boss直聘适配器移出默认包**（`packages/adapter-zhipin`，不是 `@jc/ext` 依赖；公开发布前再拆独立 Git 仓）
- [x] 主仓库只留适配器接口 + 手动粘贴兜底 + 海外 ATS 配置 + 适配器编写模板

### M0b.3 开源基建

- [x] **AGPL-3.0 LICENSE**
- [x] **CLA 机器人工作流与签名文件**（真实 GitHub 上启用 bot 需仓库管理员操作）
- [x] README：一句话定位、快速开始、**支持边界**、**能力边界**
- [x] CONTRIBUTING：明确不接受的贡献方向
- [x] Issues 只收 bug 与适配器失效；使用问题走 Discussions

### M0b.4 发布

- [x] 构建产物与安装说明（源码构建 + 开发者模式加载 + `pnpm zip`）
- [x] **不上架国内任何商店，不托管在线实例，不内置默认 Key**
- [x] 海外商店元数据草稿：`store/chrome/listing.md`、`docs/PRIVACY.md`、`docs/LIMITED-USE.md`（提交商店需真人账号）

**首次发布是一次性宣传机会（Show HN / GitHub trending），确认产品真的好用再打这张牌。**

---

## 阶段 1：抽出 `core`

在 0b 稳定后做，避免过早抽象。

- [x] `packages/core`：类型、实体校验、状态机、纯函数（已在 M0.1 起就隔离，此处只做整理）
- [x] 中/英文 prompt 目录（仍在 `packages/core/src/prompts/{cn,en}`；不提前拆成独立包）
- [x] 适配器接口 + 海外 ATS 配置；国内站点不进默认包
- [ ] UI 组件包抽出（无必要：只有一个客户端）
- [x] 依赖方向用 eslint 强制（core 禁止 chrome/document/fetch/react/@ai-sdk）

**验收：** `core` 的测试可在纯 Node 环境跑通，不需要任何浏览器模拟。

---

## 阶段 2：海外托管版

### M2.1 英文轨

- [x] `prompts-en`：全部功能的英文 prompt（**不是翻译，是重写**）
- [ ] 英文评估集 fixtures（离线断言已覆盖英文 prompt 禁令；真人英文 JD 评估需账号）
- [x] Greenhouse / Lever / Indeed / Ashby 适配器 + fixture 测试

### M2.2 服务端（闭源）

- [ ] Supabase：Auth + Postgres + RLS
- [ ] 模型代理端点（额度控制、prompt 托管）
- [ ] 适配器远程配置下发（**仅数据，MV3 红线**）
- [ ] 云同步：profile、weakSpots、分析历史
- [ ] 结果回填存储与聚合

### M2.3 计费

- [ ] Stripe：周包 + 月订阅 + Customer Portal
- [ ] 信用点额度系统（深度准备包与模拟面试各自计费）
- [x] `HostedProvider` 契约与失败闭合（无 token / 连不上 / 流式未开放均明确失败）
- [ ] 真实服务端实现（Supabase / Stripe / 额度）—— 阻塞于外部账号，见 `docs/HOSTED-API.md`

### M2.4 商店上架

- [x] 隐私政策 + Limited Use 声明（仓库内文档；上架需挂到一次点击可达的 URL）
- [x] 商店描述用单一用途一句话（`store/chrome/listing.md`）
- [x] 权限最小化：optional host_permissions、无 `storage.sync`
- [ ] 数据披露表单如实填写（需商店后台）
- [x] **产品改名 RoleReady**（PRD §0 D2）
- [x] 提交前自查清单已写入 listing；实际上传需 Chrome 开发者账号

### M2.5 埋点与指标

- [ ] PRD §10 行为漏斗（**仅托管版、仅登录用户、明确披露**）
- [ ] 质量指标：改写接受率、实体校验打回率、各站点提取失败率
- [ ] 自托管 → 托管转化率（"蚕食"张力的关键读数）

---

## 贯穿全程的硬性约束

这些不属于任何单个里程碑，每次提交都适用：

1. `core` 不引用任何浏览器 API（lint 强制）
2. 任何 LLM 输出必须过 zod schema
3. 任何简历改写必须过实体校验，无例外
4. 简历原文与 API Key 绝不进日志/监控/导出
5. 只在用户主动点击后提取页面，不后台扫描
6. 远程配置只能是数据，不能是代码
7. 不输出数字匹配分、不承诺学习时长、不宣传绕过 ATS
8. 每个失败路径都有明确的用户可见行为，不允许"分析失败"作为终点

---

## 建议的下一步

开源自用客户端的程序化路径已经闭环。不要再把「请到本机点 Chrome」当成停工条件。

仍需**真人账号**才能做的事（见最终交付报告）：真实模型 Key 看输出质量、Chrome 商店账号提交、Sentry 项目、托管 API 部署、Boss 适配器独立 Git 仓、CLA bot 在 GitHub 上启用。

再改主要是锦上添花：更多站点选择器、英文 UI、真实托管计费。
