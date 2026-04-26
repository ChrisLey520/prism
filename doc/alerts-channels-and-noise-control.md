# 告警：通道重试/签名校验 + 静默降噪（规划）

## 1. Webhook / 企微 / 飞书：通道重试

### 1.1 失败分类

- **可重试**：网络错误、5xx、429（尊重 `Retry-After`）
- **不可重试**：4xx（除 429），例如鉴权失败/签名校验失败/参数错误

### 1.2 重试策略（建议默认）

- 指数退避：1s / 2s / 4s / 8s / 16s
- 最大窗口：10 分钟（超过窗口直接丢弃并记录）
- 幂等：每次投递带 `deliveryId`（UUID）与事件指纹，避免重复触发下游副作用

### 1.3 签名校验（Webhook）

- Header：
  - `X-Prism-Timestamp`: unix ms
  - `X-Prism-Signature`: `v1=<hex(hmac_sha256(secret, timestamp + '.' + body))>`
- 防重放：服务端可选校验 timestamp 与当前时间差（例如 <= 5min）

### 1.4 企微/飞书

- 企微：遵循官方回调签名（或自有 webhook 统一签名协议）
- 飞书：同上

## 2. 静默规则与降噪

### 2.1 静默（Silence）

- Scope：按 `projectKey` +（可选 `fingerprint/release/env`）匹配
- Duration：`silenceMinutes`（已有字段）或显式 start/end
- 行为：命中静默时仍记录“被抑制次数”，但不投递通道

### 2.2 重复告警抑制（Dedup）

- DedupKey：`projectKey + ruleId + (fingerprint?) + (release?) + (env?)`
- 在 `silenceMinutes` 窗口内只发一次，后续累积计数

### 2.3 汇总投递（Digest，可选）

- 每 N 分钟汇总一次：包含 top fingerprints、top routes、数量、增长率

