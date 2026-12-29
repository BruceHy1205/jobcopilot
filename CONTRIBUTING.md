# 如何贡献

这是作者求职时自己写的工具，开源分享，**不承诺支持与响应时间**。

## 沟通渠道

| 类型 | 去哪 |
|---|---|
| 使用问题、怎么配模型、演示模式 | Discussions |
| Bug（崩溃、校验误杀、构建失败） | Issues，用 bug 模板 |
| 某个招聘站点提取失效 | Issues，用 adapter 模板 |
| 新功能想法 | Discussions。先讨论再写代码。 |

不要开空白 Issue。

## 不接受的贡献

以下方向会直接关闭，没有例外：

- **自动投递、自动填表、自动点击申请**
- **批量抓取岗位、翻页爬取、调用招聘站内部 API**
- **绕过平台检测、伪装成官方客户端、隐藏扩展特征**
- **在 LinkedIn 页面注入 UI 或读取其 DOM**（其用户协议明确禁止）
- **宣传或实现「绕过 ATS / 欺骗筛选」**
- **把 Boss直聘或其他国内平台适配器合并进主扩展包**（见下）

这些不是风格问题，是产品边界和用户账号风险。

## 适配器

主仓库只收录：

- 适配器**接口与匹配代码**（`packages/core/src/adapters`）
- 海外 ATS 的数据配置（Greenhouse / Lever / Indeed / Ashby）+ 通用兜底
- 手动粘贴 JD

国内站点适配器（包括 Boss直聘）**不得**作为 `@jc/ext` 的默认依赖。它们放在 `packages/adapter-zhipin`（待拆到独立仓库）。使用者自行把 JSON 配进设置页的「额外适配器」。

写新适配器：

1. 复制 `docs/adapters/TEMPLATE.json`
2. 用脱敏 HTML fixture 写测试（不要提交登录态或个人信息）
3. 只读当前页 DOM，不发网络请求
4. 把 JSON 贴进设置页即可验证，不必改扩展代码

## 开发

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm lint
pnpm --filter @jc/ext build
```

`packages/core` 禁止引用 `chrome` / `document` / `fetch` / React / AI SDK。模型访问只通过 `ModelProvider`。

提交前确认测试全绿。不要在 commit 里放入 API Key、简历原文、真实 JD 里的个人信息。

## 许可证

客户端 AGPL-3.0。第一个外部 PR 合并前必须签署 [CLA.md](./CLA.md)。未签署的 PR 不会被合并。
