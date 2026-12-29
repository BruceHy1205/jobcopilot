# Changelog

## 0.1.0 — 2026-09-13

开源自用客户端的第一份可交付版本（公开名 RoleReady）。

- 主流程：粘贴或提取 JD → 差距诊断 → 简历改写（实体校验）→ 面试题 → 突击清单 → 文字模拟面试
- 演示模式：无 API Key 也可走通 UI
- BYOK：任意 OpenAI 兼容接口；中/英文 prompt（英文为重写而非翻译）
- 页面提取：Greenhouse / Lever / Indeed / Ashby + 去导航正文兜底；LinkedIn 不读 DOM（可粘贴或右键添加选中文本）
- Boss直聘适配器不进默认包，以可选 JSON 安装
- 开源基建：AGPL-3.0、CLA、CONTRIBUTING、CI、隐私与 Limited Use 草案
- 托管 SaaS：仅接口约定与失败闭合的 stub，本仓库无服务端
