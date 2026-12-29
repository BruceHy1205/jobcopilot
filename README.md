# RoleReady

先从**自己收集的一批职位**里挑出值得准备的，再针对选定职位做差距诊断、简历改写、面试题、突击清单和文字模拟面试。

> 公开产品名 **RoleReady**。仓库代号 `JobCopilot` 仅为历史名。"Copilot" 是商标，不要用于商店上架。

它不是自动投递工具，不是岗位爬虫，也不宣传「绕过 ATS」。

## 当前状态

开源自用客户端已可交付（演示模式 + BYOK）。海外托管 SaaS 只预留了接口，本仓库没有服务端。

- 粘贴 JD，从当前页提取（Greenhouse / Lever / Indeed / Ashby + 去导航正文兜底），或在任意网页选中文字后右键「添加为职位描述」
- **LinkedIn 不读 DOM**；可粘贴，也可选中后右键添加（用户主动提交的文本，不是适配器抓取）
- 批量筛选：硬条件只在 JD 写明冲突时淘汰，其余规则只排序；模型只细看前 N 份
- 差距诊断 / 简历改写（实体校验） / 面试预测 / 突击清单 / 文字模拟面试
- **演示模式**：没有 API Key 也能把主流程点通（规则生成，不是模型）
- 中英文 prompt（英文是重写，不是翻译）
- 离线评估集：`evals/fixtures/` + `pnpm test`

Boss直聘适配器**不在默认安装包内**。需要时把 `packages/adapter-zhipin` 的 JSON 贴进设置 → 适配器。公开发布前该目录应拆到独立仓库。

## 支持边界

这是作者求职时自己写的工具，开源分享，**不承诺支持、响应时间或兼容每一家招聘站**。

- Issues 只收崩溃 / 校验误杀 / 构建失败，以及适配器失效（用对应模板）
- 使用问题走 Discussions
- 不接受：自动投递、批量抓取、绕过平台检测、LinkedIn DOM 读取、把国内站点适配器合进主包

## 能力边界（防造假）

改写建议必须锚定简历原文；缺事实就提问，不编造。但仍有三条局限，不要过度宣传：

1. **中文专有名词容易漏报**（没有大小写标记，靠词表）
2. **语义级夸大无法拦截**（没引入新实体，但把职责说大了）—— 必须看 diff
3. **宁可误删一条建议，也不放一条造假**

## 本地运行

见 [`docs/INSTALL.md`](docs/INSTALL.md)。摘要：

```bash
pnpm install
pnpm --filter @jc/ext dev
```

Chrome → `chrome://extensions` → 开发者模式 → 加载 `apps/ext/.output/chrome-mv3`。

第一次可以开演示模式，或到设置页填 API Key 和简历（DeepSeek / 通义 / Kimi / OpenRouter / 本地 Ollama，以及任何 OpenAI 兼容接口）。

「从当前页提取」只在点击后申请读取当前站点，不会后台扫描。

```bash
pnpm test          # 默认测试，不调模型
pnpm eval          # 有 EVAL_API_KEY 时跑真实模型评估，否则 skip
pnpm typecheck
pnpm lint
pnpm --filter @jc/ext build
pnpm zip           # Chrome 商店 / 分发用的 zip
```

简历和 Key 只存在 `chrome.storage.local`，不会走 `storage.sync`。BYOK 路径下内容只发给你自己填的模型接口。设置页可以导出 JSON（不含 API Key / 托管 token）或一键清除全部本地数据。

## 仓库结构

```
packages/core              纯 TypeScript：类型、实体校验、prompt、pipeline、适配器、演示 stub
packages/adapter-zhipin    可选适配器，不是 @jc/ext 的依赖
packages/hosted-contract   海外托管 API 的类型与路径常量（无服务端）
packages/resume-template   A4 简历 HTML 渲染（吃 resume.json / toJsonResume 导出）
apps/ext                   WXT + React 扩展
evals/                     离线性质断言 + 人工评估模板
store/chrome/              商店文案草稿
docs/                      PRD / 架构 / 开发计划 / 隐私 / 安装
```

`core` 的纯净性由 eslint 强制：禁止 `chrome` / `fetch` / `react` / `@ai-sdk/*`。模型调用通过 `ModelProvider` 注入。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | 产品需求，决策的唯一依据 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 分层、实体校验、Prompt 评估、扩展运行时 |
| [`docs/DEVELOPMENT-PLAN.md`](docs/DEVELOPMENT-PLAN.md) | 里程碑与验收标准 |
| [`docs/BATCH-SCREENING.md`](docs/BATCH-SCREENING.md) | 批量岗位筛选的技术方案与开发计划（提案） |
| [`docs/INSTALL.md`](docs/INSTALL.md) | 安装与打包 |
| [`docs/PRIVACY.md`](docs/PRIVACY.md) | 隐私政策（BYOK 默认不收集） |
| [`docs/LIMITED-USE.md`](docs/LIMITED-USE.md) | Chrome 商店 Limited Use |
| [`docs/HOSTED-API.md`](docs/HOSTED-API.md) | 托管接口约定（无实现） |
| [`docs/OPEN-SOURCE-STRATEGY.md`](docs/OPEN-SOURCE-STRATEGY.md) | 开源边界与许可证 |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | 贡献指南与不接受的方向 |
| [`CLA.md`](CLA.md) | 贡献者许可协议 |

阅读顺序：PRD → 架构 → 开发计划。

## 商业结构

| | 内容 | 许可 / 商业化 |
|---|---|---|
| **客户端（扩展）** | 全部功能，含完整 Prompt、BYOK 直连 | **AGPL-3.0 开源**，自托管免费 |
| **服务端** | 计费、云同步、跨设备记忆、适配器下发、聚合数据 | 闭源，仅海外托管版；本仓库只有 stub |

**不做 open core。** 国内不做商业化（个人开发者无生成式 AI 备案）。海外商店上架需要开发者账号，材料已准备，提交本身需要真人操作。

## 设计原则

1. **不做自动投递、不做岗位爬取。**
2. **不在 LinkedIn 注入 UI 或读取其 DOM。**
3. **AI 绝不编造用户经历。**
4. **不宣传「绕过 ATS 筛选」。**
5. **不输出伪精度。** 不给数字匹配分，不承诺学习时长与面试通过率。
