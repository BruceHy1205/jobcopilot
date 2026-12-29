# 安装 RoleReady（开源自用）

公开产品名 **RoleReady**。仓库代号仍是 JobCopilot。

本扩展**不上架国内应用商店**，也没有内置 API Key。海外 Chrome 商店上架需要开发者账号，材料在 `store/chrome/listing.md`。

## 从源码加载（开发者模式）

```bash
pnpm install
pnpm --filter @jc/ext build
```

1. Chrome 打开 `chrome://extensions`
2. 打开「开发者模式」
3. 「加载已解压的扩展程序」
4. 选 `apps/ext/.output/chrome-mv3`

点工具栏图标打开侧边栏。第一次可以开演示模式走通主流程，或到设置页填入自己的 OpenAI 兼容 API Key 和简历。

开发时用 `pnpm --filter @jc/ext dev` 代替 `build`，改代码会自动重载。

## 打包 zip（商店 / 分发）

```bash
pnpm zip
```

产物在 `apps/ext/.output/`。提交商店前核对：无远程代码、无混淆、描述用单一用途一句话（见 `store/chrome/listing.md`）。

## 国内站点提取（可选）

默认包不含 Boss直聘选择器。把 `packages/adapter-zhipin` 里的 JSON 贴进设置 → 适配器。开源公开发布前该目录应拆到独立仓库。
