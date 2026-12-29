# 托管 API 约定（无服务端实现）

海外 SaaS 的服务端是闭源的，**不在本仓库**。客户端通过 `@jc/hosted-contract` 与 `HostedProvider` 预留对接。

## 行为

- 未填 `hostedToken`：明确抛 `missing_credentials`，不会静默请求任何主机。
- 填了地址但连不上：明确失败，提示改用 BYOK。
- `streamChat`（模拟面试）：当前直接失败并说明尚未开放。
- 计费、登录、额度、适配器远程下发：仅有路径常量与信用点表，没有实现。

## 路径（`HOSTED_PATHS`）

| 路径 | 用途 |
|---|---|
| `POST /v1/generate` | 结构化生成 |
| `POST /v1/stream` | 模拟面试流式（未开放） |
| `GET /v1/credits` | 额度 |
| `GET /v1/adapters` | 适配器数据下发（只允许 JSON 选择器，禁止远程代码） |

## 阻塞项

要真正跑通托管轨，需要独立部署的服务端、账号体系、Stripe、以及商店上的隐私披露。开源自用请走 BYOK 或演示模式。
