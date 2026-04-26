# Prism 安全：敏感字段脱敏策略（SDK）

本文件说明 Prism SDK 在 **payload/breadcrumb** 里对敏感字段的默认处理方式，以及如何扩展。

## 1. 默认策略（denylist）

SDK 在清洗 payload 时会对以下 key（**大小写不敏感**）默认脱敏为 `"[Redacted]"`：

- `password`
- `passwd`
- `token`
- `authorization`
- `cookie` / `cookies`
- `secret`
- `apikey` / `api_key`
- `accesstoken` / `access_token`
- `refreshtoken` / `refresh_token`

实现位置：`packages/prism-sdk/src/core/sanitize.ts`（`DEFAULT_DENY`）。

## 2. 扩展方式（可配置）

业务可以通过 SDK 配置扩展 denylist：

- `sensitiveKeys?: string[]`
  - 语义：在默认 denylist 的基础上增加字段名
  - 建议：把业务内部常见的敏感字段统一收敛在一处配置（例如 `phone`、`idCard`、`email`、`address` 等）

## 3. 设计取舍（为什么是 denylist）

- denylist 对“未知 payload 结构”更安全：默认先红线保护高风险字段名，避免误上报凭据类信息。
- allowlist 虽然更严格，但会显著降低可观测性（需要业务维护字段列表，且易遗漏）。

因此当前采取：
- **默认 denylist + 可扩展**（业务按合规要求继续追加）
- 同时对 payload 进行裁剪：最大深度/键数/数组长度/字符串长度（防止超大对象、循环引用、DOM 等）

