# Prism SDK 数据采集与上报技术方案

本文档描述 Prism 前端/小程序 SDK 的封装方式、需要采集的数据、采集与处理流程、清洗策略、削峰与可靠性策略、以及上报方式与选型/降级策略。

> 目标：在不侵入业务代码的前提下，实现**高质量事件采集**（错误/性能/行为上下文）与**可控上报**（可靠、可扩展、可降级），并让服务端能进行聚合与告警。

相关安全文档：
- `doc/security-sensitive-fields.md`（默认敏感字段 denylist + 扩展方式）

---

## 1. 范围与术语

### 1.1 规范用语（严格模式）

为避免“看起来可行但不可验收”的表述，本文使用 RFC 2119 风格的规范用语：

- **MUST**：必须实现/必须满足，否则视为不符合方案
- **SHOULD**：强烈建议实现；不实现需给出明确理由与替代方案
- **MAY**：可选能力；不影响基线验收

### 1.2 术语定义（统一口径）

- **SDK**：`@prism/sdk`，包含 Web 与 uni-app 端初始化封装（例如 `initPrismWeb` / `initPrismUni`）以及核心队列/批量上报能力（`PrismClient`）。
- **事件（Event）**：上报到 Prism 的结构化数据，入库后可在控制台检索与聚合。
- **Web 核心指标（Web Vitals）**：CLS/LCP/INP/FCP/TTFB 等。
- **Ingest**：服务端 `POST /v1/ingest/batch` 接收事件。
- **管理员 Token（Admin Token）**：服务端环境变量 `PRISM_ADMIN_TOKEN`；用于 Admin API 鉴权；前端通过 `VITE_PRISM_ADMIN_TOKEN` 传递。
- **上报 Token（Ingest Token）**：项目级写入凭据 `ingestToken`；仅用于 Ingest；SDK 与服务端使用 Authorization Bearer 传递；**MUST** 不对第三方插件暴露。

---

## 2. SDK 封装形态（面向业务的 API）

### 2.1 初始化

- Web：`initPrismWeb(options)`
- uni-app：`initPrismUni(options)`

初始化阶段 SDK 会：

- 建立会话（`sessionId`）
- 绑定路由（可选）
- 注册错误采集（可选：Vue errorHandler、window error、unhandledrejection）
- 注册 Web Vitals（可选）
- 安装用户自定义插件（可选）
- 启动队列定时 flush（可配置）

严格要求（MUST/SHOULD/MAY）：

- SDK **MUST** 在构造阶段完成“清洗/采样/入队/批量发送”的闭环，不依赖业务额外调用才能基本可用。
- SDK **MUST** 能在 `enabled=false` 时退化为 noop（不采集不发送）。
- SDK **SHOULD** 支持在页面卸载时尽最大努力发送（Web 端 beacon/keepalive）。

### 2.2 业务可调用能力

- `client.capture(type, payload, options?)`
- `client.addBreadcrumb(entry)`
- `client.flush(useBeacon?)`
- `client.shutdown(useBeacon?)`
- `client.getQueueLength()`

### 2.3 可配置项（现状 vs 规划）

为避免“文档写了但代码没实现”的偏差，本节明确区分：

- **现状（已实现）**：当前仓库 SDK/服务端已支持
- **规划（待实现）**：第 13 节路线图的目标能力

#### 现状（已实现，SDK CoreConfig）

- **采样**
  - `sampleRate?: number`（默认 1）
- **批量**
  - `maxBatchSize?: number`
  - `flushIntervalMs?: number`（默认 5000ms）
- **清洗**
  - `sensitiveKeys?: string[]`（额外敏感字段名，小写匹配）
- **面包屑**
  - `maxBreadcrumbs?: number`
  - `maxBreadcrumbDataChars?: number`
- **Web outbox**
  - `persistQueue?: { maxItems?: number; dbName?: string }`（仅 Web，IndexedDB）

#### 现状（已实现，Web/Uni 扩展能力）

- **Web 会话**
  - `session?: { scope?: 'tab' | 'browser'; rollingMinutes?: number }`
  - 代码：`packages/prism-sdk/src/web/session.ts`
- **可选会话事件**
  - `captureSession?: boolean`（上报 `session_start/session_end`）
  - 代码：`packages/prism-sdk/src/web/init.ts`、`packages/prism-sdk/src/uni/init.ts`
- **性能采集（默认关闭）**
  - `captureWebVitals?: boolean`（Web Vitals）
  - `captureLongTasks?: boolean`（Long Task -> `timing`）
  - `captureResourceTiming?: boolean`（Resource Timing -> `timing`）
  - `wrapFetch?: boolean`（fetch -> `http_error/http_slow`）
  - `captureInteractionTiming?: boolean`（route change/click -> `timing`）
  - 代码：`packages/prism-sdk/src/web/init.ts`

#### 规划（待实现）

- **队列上限与丢弃策略**：`maxQueueLength`、`dropPolicy`（见 Phase 0）
- **失败重试退避**：指数退避 + jitter（见 Phase 0）
- **URL query 可配置清洗**：`redactQueryKeys`（见 Phase 0）
- **对象裁剪**：`maxDepth/maxKeys/maxArrayLength/maxStringLength`（见 Phase 0）

严格要求（规划落地准则）：

- 任何新增配置项 **MUST**：有默认值、在 README/接入文档列出、并有最小单测覆盖关键分支（至少 1 条）。
- 任何新增事件类型/字段 **MUST**：更新 contracts（OpenAPI/Schema）或在文档中明确“非契约字段”。

---

## 3. 需要采集哪些数据（数据模型）

### 3.1 事件公共字段（每条事件都带）

- **标识与时间**
  - `eventId`：客户端生成（用于去重）
  - `timestamp`：客户端时间（ISO 字符串）
  - `receivedAt`：服务端入库时间（服务端生成；客户端事件体不需要携带）
- **归属与鉴权**
  - `projectKey`：项目标识（由业务配置）
  - `ingestToken`：上报凭据（由业务配置，不对插件暴露；**MUST** 仅用于请求头鉴权，不进入事件体）
- **平台与版本**
  - `platform`：`web` / `uni-`*（小程序/APP/H5 等）
  - `sdkVersion`：SDK 版本号
  - `release`（可选）：业务版本（例如 git sha / semver）
  - `env`（可选）：环境（prod/staging/dev）
- **会话与上下文**
  - `sessionId`：会话 ID
  - `route`（可选）：当前路由（脱敏/裁剪后的）
  - `device`（可选）：设备概览（userAgent、language、model 等）
  - `network`（可选）：网络类型/运营商（若可获得）
  - `breadcrumbs`（可选）：面包屑（最多 N 条）
- **payload**：事件类型相关的业务数据（强制做清洗与裁剪）

严格要求：

- 事件体 **MUST** 可 JSON 序列化且有上限（建议 64KB/条）。
- `eventId` **MUST** 足够随机/唯一，确保服务端去重有效（至少 64bit 熵，或 cuid/uuid 等）。
- `release/env/userId/route` 等可选字段 **MUST** 在缺失时不影响上报与入库。
- `ingestToken` **MUST** 仅存在于 `Authorization: Bearer <token>`（或等价）请求头；SDK **MUST NOT** 将 token 写入事件体或 breadcrumb。

### 3.2 事件类型（SDK 侧内置）

- **错误类**
  - `error`：JS/Vue/uni error、unhandledrejection
  - `resource_error`：资源加载失败（可扩展）
  - `http_error`：请求失败（可扩展）
- **性能类**
  - `web_vital`：Web Vitals（CLS/LCP/INP/FCP/TTFB）
  - `timing`：自定义耗时/打点
  - `http_slow`：慢请求（可扩展）
- **可用性**
  - `healthcheck`：SDK/端到端健康探测（可扩展）
- **自定义**
  - `custom`：业务埋点/自定义事件

---

### 3.x Web Vitals 单位约定（口径必须一致）

- **CLS**：`unitless`（无单位）
- **LCP/INP/FCP/TTFB**：`ms`

实现现状：
- SDK 侧 `web_vital.payload` 会携带 `unit` 字段（`unitless/ms`），同时控制台展示也按该约定格式化。

## 4. 数据如何获取（采集来源与方法）

### 4.1 Web 端

- **Vue 错误**：覆写 `app.config.errorHandler`
- **全局错误**：`window.addEventListener('error')`、`unhandledrejection`
- **路由**：通过 `router.afterEach` 同步当前路由（并做 URL 清洗）
- **Web Vitals**：使用 `web-vitals`（onCLS/onLCP/onINP/onFCP/onTTFB）
- **设备**：`navigator.userAgent/language/platform`
- **网络（可选）**：可扩展 `navigator.connection`（若存在）
- **HTTP（可选扩展）**：可扩展 axios 拦截器、fetch 包装器（现状：仅保留扩展点，未强依赖注入）

### 4.2 uni-app 端

- **全局错误**：`uni.onError`（若存在）
- **Vue 错误**：覆写 `app.config.errorHandler`
- **路由**：从当前页面栈获取（SDK 内 `getCurrentUniRoute`）
- **设备**：`uni.getSystemInfoSync`
- **HTTP（可选扩展）**：包装 `uni.request` 采集失败/慢请求（现状：可通过 options 开关/扩展实现）

### 4.3 面包屑（Breadcrumbs）

面包屑用于“还原用户路径与关键行为”，典型来源：

- 导航：路由变化
- 网络：关键请求失败/慢
- 交互：点击/输入（可按需扩展）

---

## 5. 获取到的数据如何处理（处理流水线）

SDK 内部统一走一条流水线：

1. **规范化（Normalize）**

- 统一字段命名与格式（例如时间 ISO、route 格式）
- 将平台差异映射到统一 schema

1. **清洗（Sanitize）**（强制）

- 过滤敏感字段（token/password/authorization 等）
- 裁剪超长字段（message/stack/url/query）
- 限制对象深度与数组长度（防止 payload 过大）
- 对不可序列化内容（循环引用/函数/DOM）做降级替换

1. **采样（Sample）**

- 全局 `sampleRate`（默认 1）
- 对高频低价值事件（如部分 `timing/custom`）**SHOULD** 支持更低的采样率（例如按事件类型 `sampleRateByType`，或在 capture options 中提供 `sampleRate` 覆盖）
- 对强制必须上报的事件（如致命错误）可 `force:true` 跳过采样

1. **入队（Queue）**

- 事件进入内存队列
- 可选：Web 端启用 IndexedDB outbox（flush 失败回灌）

1. **批量与发送（Batch + Send）**

- 达到批量阈值/时间阈值触发 flush
- 发送成功删除队列；失败保留并按策略重试/回灌

> 现状说明：目前“失败重试/退避”在 SDK 层是规划项（见 Phase 0），已具备的能力是“失败不出队 + 下次 flush 再尝试”与 Web 端可选 outbox。

严格要求：

- 清洗 **MUST** 发生在入队前（保证 outbox/队列中不会出现未清洗数据）。
- 采样 **MUST** 发生在入队前（避免队列被低价值事件占满）。
- 批量发送 **MUST** 在服务端可幂等处理（当前通过 `(projectId,eventId)` 去重满足）。

---

## 6. 是否需要数据清洗？如何清洗？

结论：**必须清洗**。

理由：

- payload 可能包含**隐私信息**（用户输入、token、cookie、手机号等）
- payload 可能包含**超大对象**（错误对象、响应体、堆栈、query）
- payload 可能包含**不可序列化对象**（循环引用、函数、DOM、Proxy）
- 直接上报会导致：网络放大、服务端存储爆炸、查询变慢、合规风险

### 6.1 清洗策略（建议基线）

- **字段黑名单**：对 key 名称做大小写无关匹配（如 `password/token/authorization/cookie/secret`）
- **URL 清洗**：去除敏感 query 参数（token、sign 等），并限制长度
- **堆栈裁剪**：保留前 N 行或前 M 字符，防止无限膨胀
- **对象裁剪**：限制深度（例如 5 层）与最大键数（例如 50）
- **数组裁剪**：最多保留前 N 项（例如 50）
- **文本裁剪**：message 等字段限制字数（例如 512/2048）
- **面包屑限制**：条数上限 + 单条 data 序列化长度上限

> 现状：SDK 已实现敏感字段清洗与面包屑裁剪；可按上述基线继续增强。

严格要求（合规最低线）：

- SDK **MUST** 默认清洗常见敏感字段（token/password/authorization/cookie/secret）。
- SDK **SHOULD** 提供“业务注入自定义敏感 key 列表”的能力（现状已支持 `sensitiveKeys`）。
- 清洗逻辑 **MUST** 可测试：至少覆盖“嵌套对象/数组/字符串超长/URL query”四类。

---

## 7. 是否需要削峰去谷？怎么做？为什么？

结论：**需要削峰去谷**，但方式应“保错误、限噪声”。

### 7.1 为什么要削峰

- **突发流量**：线上事故、循环报错会产生事件风暴
- **用户侧抖动**：弱网/离线导致积压并在恢复时集中发送
- **服务端保护**：避免 Ingest 被打爆导致其他类型事件也无法上报

### 7.2 SDK 侧削峰手段

- **采样（优先）**：对高频事件降低采样率；错误类可强制上报
- **批量发送**：减少请求数；更平滑的带宽占用
- **队列上限（规划项）**：超过上限丢弃低优先级事件（保留 error/web_vital）
- **节流 flush**：限制 flush 频率（例如 5s）
- **失败回退（规划项）**：失败时指数退避重试（可扩展）

严格要求（削峰策略）：

- SDK **MUST** 在“错误风暴”场景下避免无界内存增长（通过队列上限/丢弃策略/采样三者之一或组合实现）。
- SDK **SHOULD** 对 error 类事件提供 `force` 语义，确保关键错误不被采样丢弃（现状已支持）。

### 7.3 服务端侧削峰建议

- **鉴权与限流**：按 `projectKey`/IP 限流（已有 Throttle 基线）
- **写入去重**：`(projectId, eventId)` 唯一约束（已做）
- **聚合桶**：对趋势类指标走预聚合（已有 hourly bucket）

---

## 8. 数据如何上报（方式、策略、选型、降级）

### 8.1 上报方式（传输层）

SDK 对传输层抽象为 `transport.send(...)`，并由平台提供实现。

建议接口（便于正确处理 429/降级/重试）：

- `transport.send({ url, body, headers, useBeacon?, contentType? }) => Promise<{ ok: boolean; status?: number; retryAfterMs?: number }>`
- **Web**
  - `fetch`（默认）
  - `navigator.sendBeacon`（可选：页面卸载场景）
- **uni-app**
  - `uni.request`

### 8.2 是否支持多方案与降级？

结论：**要支持**（尤其 Web）。

原因：

- `sendBeacon` 在卸载阶段更可靠，但有体积与行为限制
- `fetch` 更通用，但在页面关闭/跳转时可能被取消（取决于 keepalive/浏览器策略）
- 在弱网/跨域/兼容性场景需要 fallback

推荐策略（Web）：

- 平时：`fetch`
- `flush(true)` 或 `shutdown(true)`：优先 `sendBeacon`，失败则回退 `fetch(keepalive)`（或保留队列）

> 现状说明：当前 SDK 已将 transport 抽象出来；Web 端 `useBeacon` 的具体策略属于 transport 实现细节（可按本节建议完善）。

严格要求（传输与降级）：

- Web 端传输层 **SHOULD** 同时支持 `fetch` 与 `beacon` 两套路径，并允许在运行时选择（flush/useBeacon）。
- uni-app 端传输层 **MUST** 使用 `uni.request` 并保证失败不丢（至少留在内存队列；若后续有本地持久化则更佳）。

uni-app 策略：

- `uni.request` 为主；失败保留队列，下次 flush 再发

### 8.3 单次还是批量？

结论：**默认批量**。

原因：

- 显著降低请求数与 TLS/HTTP 开销
- 更利于削峰（平滑发送）
- 服务端也更容易做吞吐控制（批量 ingest）

但要保留“关键场景强制单次/立即 flush”的能力：

- 致命错误：可 `force:true` 并触发即时 flush
- 页面卸载：用 beacon/keepalive 尝试尽快发出

---

## 9. 如何选择上报策略（策略选择规则）

策略选择建议按以下维度组合：

1. **事件优先级**

- P0：`error`（force）、关键 `web_vital`
- P1：`http_error/resource_error`
- P2：`timing/custom/healthcheck`

1. **运行状态**

- 页面卸载/隐藏：优先 beacon / keepalive
- 前台稳定：批量 + 定时 flush

1. **网络状态（可选扩展）**

- 弱网：降低 flush 频率、降低低优先级采样率、启用 outbox
- 离线：只入队不发送；恢复后逐步 flush

1. **队列压力**

- 队列接近上限：丢弃低优先级，保留错误与关键指标

可配置项（建议对外暴露为 options）：

- `maxBatchSize`
- `flushIntervalMs`
- `sampleRate`
- `persistQueue`
- （后续）`maxQueueLength` + `dropPolicy`

---

## 10. 与服务端/控制台的契约说明

- Ingest：`POST /v1/ingest/batch`
- Admin：事件检索、趋势 hourly 桶、Web Vitals 聚合（`GET /v1/admin/metrics/web-vitals`）

Web Vitals 口径（当前实现）：

- 按 `receivedAt` 的日期分桶
- 指标来自 payload 的 `name/value`
- 输出 `count/avg/p75`
- p75 为 nearest-rank（`ceil(0.75*n)`）

补充说明：

- CLS 为无单位小数；其余 vitals 通常为毫秒（ms）
- 控制台显示口径：CLS 保留 3 位小数，其余指标保留 2 位小数

严格要求（契约治理）：

- 任意对外 API 的变更 **MUST** 同步更新 `packages/prism-contracts`（OpenAPI/Schema）并说明版本策略。
- 任意聚合口径（例如 p75 定义）变更 **MUST**：在本文档与 API 响应中体现（或增加版本号/参数）。

---

## 11. 后续增强（建议）

- **DB 端聚合 Web Vitals**：避免 `take: 10_000` 截断导致偏差
- **重试策略**：指数退避 + jitter + 最大重试窗口
- **更完整的数据清洗**：统一深度/数组长度裁剪与 schema 验证
- **优先级队列与丢弃策略**：保错误与关键 vitals，丢噪声

---

## 12. 与主流产品能力对齐检查（差距清单）

本节对标 Sentry / Datadog RUM / New Relic Browser 等主流可观测产品的常见能力域，列出 Prism 当前状态与差距，作为规划依据。

### 12.1 已具备（MVP 主链路闭环）

- **采集**：错误（Vue/global/uni）、面包屑、Web Vitals、可扩展插件
- **清洗**：敏感字段清洗 + 裁剪（基线）
- **采样**：全局 `sampleRate` + 单事件 `sample/force`
- **可靠性**：批量队列 + Web 可选 IndexedDB outbox（弱网场景加分）
- **入库**：服务端鉴权、去重、存储与检索
- **聚合**：hourly bucket；Web Vitals 聚合（p75/avg/count）
- **告警**：阈值 + 静默 + 多渠道（企微/飞书/webhook）
- **可视化**：事件流、详情（含符号化）、设置、Web Vitals 看板

### 12.2 主要差距（按影响面排序）

- **Issue/Grouping（错误聚合）缺失**
  - 主流：按指纹聚合为 Issue（趋势、回归、影响用户、状态流转）
  - Prism：当前以“事件”为中心，仅能列表检索，排障效率与运营能力弱
- **会话/用户维度的产品化缺失**
  - 主流：会话列表、会话重放（可选）、错误会话率、影响用户数
  - Prism：虽有 `sessionId`，但未形成会话聚合/会话指标
- **Release Health 缺失**
  - 主流：版本分布、崩溃率/错误率、版本回归对比、自动关联 sourcemap
  - Prism：仅支持 `release` 字段过滤，缺版本指标与管理流程
- **性能“归因”能力不足**
  - 主流：Long Task/TBT、资源瀑布、慢请求详情、交互耗时分解
  - Prism：已有 Web Vitals 指标，但缺归因与网络/资源层细节
- **动态采样/配额/回压缺失**
  - 主流：服务端配额与客户端自适应采样、429 指导降级
  - Prism：当前采样较静态，缺“事故风暴”下的系统化保护
- **合规与 PII 管控不足**
  - 主流：可配置 PII 规则、URL 参数策略、数据删除/保留策略（项目级）
  - Prism：清洗偏工程实现，缺可配置与审计能力

---

## 13. 详细规划路线图（完善版）

本节给出“从 MVP → 生产可用 → 规模化/产品化”的详细规划。每个阶段包含：目标、关键能力、数据采集点、SDK/服务端/控制台工作项、验收标准与风险。

> 约定：下文用 **P0/P1/P2** 表示优先级；用 **Phase 0/1/2/3** 表示交付阶段。

### Phase 0（1~2 周）：生产可用基线（可靠性 + 合规最低线）

#### 目标

- 在不扩展太多产品形态的前提下，把“采集→上报→入库→查看→告警”做成稳定可长期跑的生产基线。

#### P0 工作项（SDK）

- **队列上限与丢弃策略（Drop Policy）**
  - 增加 `maxQueueLength`（默认如 500）
  - 触顶策略：优先丢弃低优先级（`custom/timing/healthcheck`），保留 `error/web_vital/http_error/resource_error`
  - 记录本地统计：`droppedCountByType`（可选上报为 `healthcheck`）
  - 验收：压测模拟 10k 事件风暴，队列不无限增长；error 仍能入队并 flush
- **失败重试（指数退避 + jitter）**
  - flush 失败后，不应每个 interval 都立即重试（放大风暴）
  - 引入退避：例如 1s/2s/4s/8s… 上限 60s + 随机抖动 0~500ms
  - 验收：断网 5 分钟不刷爆网络；恢复后逐步出队
- **Web 上报降级策略完善**
  - `flush(true)/shutdown(true)`：优先 beacon；失败 fallback 到 fetch(keepalive)
  - 验收：页面关闭/刷新时尽可能把队列发送出去（在浏览器允许范围内）

#### P0 工作项（清洗/合规）

- **可配置的 URL query 清洗策略**
  - SDK options 支持：`redactQueryKeys`（默认包含 token/sign/auth 等）
  - 验收：带敏感参数的 URL 不会原样上报
- **payload 深度/键数/数组长度限制**
  - 统一实现：`maxDepth/maxKeys/maxArrayLength/maxStringLength`
  - 验收：任意巨大对象上报不会超过服务端单条限制（例如 64KB）

#### P0 工作项（服务端）

- **服务端限流与回压（基线）**
  - Ingest 接口按 `projectKey`/IP 限流（已有 throttle 可加强）
  - 返回 429 时客户端识别为可重试并退避（Phase 0/1 联动）

#### 验收标准（Phase 0）

- 弱网/离线/错误风暴情况下：不崩、不刷爆、能恢复；
- 数据不泄露敏感信息（URL/token/password 等）；
- 告警规则能稳定评估与投递。

#### 风险与回滚（Phase 0）

- 风险：重试/退避策略错误导致“长期不发送”或“发送风暴”
  - 回滚：保留 feature flag（例如 `retryPolicy=none`）可一键关闭退避，回到“下次 flush 再尝试”
- 风险：清洗过度导致排障信息不足
  - 回滚：分级清洗（prod 严格、staging 宽松）或提供 allowlist

---

### Phase 1（2~4 周）：错误聚合（Issue/Grouping）与排障效率提升

#### 目标

- 把“事件”升级为“问题（Issue）”视角，显著提升排障效率与运营能力。

#### 关键能力

- **指纹（Fingerprint）**：对 error 类事件生成稳定指纹（message + stack top frames + release 可选）
- **Issue 聚合表**：`Issue` / `IssueOccurrence`（或从 Event 聚合视图）
- **趋势**：Issue 维度的 24h/7d 计数趋势、首次出现/最近出现
- **影响面**：影响会话数/用户数（若 userId 可用）

#### SDK 数据采集补齐（P0）

- `error.payload` 至少保证：
  - `message`
  - `stack`（尽可能）
  - `filename/lineno/colno`（Web）
  - `componentName/info`（Vue）
- 验收：同一错误在不同用户/会话产生能被聚合为同一 Issue

#### 服务端实现（P0）

- 新增表（示例）：
  - `Issue(id, projectId, fingerprint, title, firstSeenAt, lastSeenAt, totalCount, lastEventId, status, assignee?)`
  - 可选：`IssueDailyStat(issueId, day, count)`
- 写入路径：
  - Ingest 写入 Event 后，对 `type=error` 异步/同步计算 fingerprint 并 upsert Issue
  - 采用事务或幂等策略，避免重复计数

#### 控制台（P0）

- 新增“问题（Issues）”页面：
  - 列表（title、lastSeen、count、趋势 sparkline）
  - 详情（示例堆栈、受影响版本、路由、面包屑抽样）

#### 验收标准（Phase 1）

- 同类错误能自动聚合；
- 用户从“看海量事件”变成“先看最重要的 Issue”；
- 告警可从“阈值规则”升级到“某 Issue 在窗口内激增”。

#### 风险与回滚（Phase 1）

- 风险：指纹过粗导致“不同错误被合并”；过细导致“同错不聚合”
  - 回滚：指纹策略版本化（fingerprintVersion），允许服务端按版本切换

---

### Phase 2（4~8 周）：会话/版本（Release Health）与运营指标

#### 目标

- 形成“会话/版本/环境”维度的健康度视图：错误会话率、版本回归、影响用户。

#### SDK 补齐（P0）

- `sessionId` 生成策略统一并可配置（例如：30min 滚动、tab 级）
- 采集 `userId`（可选：由业务注入）
- 补齐“会话开始/结束”事件（可选）：
  - `custom`：`session_start/session_end` 或专用类型（建议专用，便于聚合）

#### 服务端（P0）

- 新增会话聚合表或物化视图：
  - `Session(projectId, sessionId, firstSeenAt, lastSeenAt, release, env, userId?)`
  - `SessionStatDaily(day, totalSessions, errorSessions, errorRate, topIssues...)`
- 新增版本健康度聚合：
  - `ReleaseDaily(day, release, totalSessions, errorSessions, errorRate, p75Vitals...)`

#### 控制台（P0）

- “版本健康度”页：
  - release 列表、错误会话率、回归对比
  - sourcemap 上传与 release 绑定提示（运维路径）

#### 验收标准（Phase 2）

- 能回答：哪个版本更差？影响多少会话/用户？哪些 Issue 造成的？

#### 风险与回滚（Phase 2）

- 风险：userId/sessionId 合规与隐私风险
  - 回滚：默认不采集 userId；仅业务显式注入才上报；并文档化用途与保留策略

---

### Phase 3（8~12 周）：性能归因与更强的 Web Vitals/网络观测

#### 目标

- 从“知道慢”提升到“知道为什么慢”，形成可行动的性能诊断能力。

#### SDK 增强（P0/P1）

- **Long Task**（PerformanceObserver）
- **资源加载失败与关键资源耗时**（resource timing）
- **网络详情**：fetch/axios 拦截器增强（status、duration、retry）
- **交互**：关键点击/路由切换耗时（可配置）

#### 服务端聚合（P0）

- Web Vitals 聚合从“应用层扫描”升级为：
  - DB 端聚合（避免 take 截断）
  - 预聚合表（按 day/release/metric 维度）
- 建立“性能看板”所需的统计口径：
  - p50/p75/p95、样本数、分布桶（可选）

#### 控制台（P0）

- 性能页（Vercel 风格的简洁看板）：
  - vitals 多指标趋势
  - 慢请求 top（按 route/release）
  - Long task 分布（可选）

#### 验收标准（Phase 3）

- 能回答：为什么 LCP/INP 变差？是哪些路由/版本/资源/请求导致？

#### 风险与回滚（Phase 3）

- 风险：采集过重影响页面性能（PerformanceObserver/资源 timing）
  - 回滚：采集开关默认关闭；按采样比例与白名单逐步放量

---

## 14. 里程碑与交付清单（建议）

为保证规划“可落地”，建议每个 Phase 都按以下交付物闭环：

- **SDK**
  - 版本发布（semver）
  - 接入文档 + 迁移说明
  - 单测覆盖关键策略（清洗/采样/队列/退避）
- **服务端**
  - OpenAPI 更新 + contracts 同步
  - 数据迁移脚本（Prisma migrate）
  - 关键聚合/告警单测
- **控制台**
  - i18n 文案齐全（zh-CN/zh-TW/en-US）
  - 关键页面空状态/错误状态完善
- **运维**
  - 配置项清单（env）
  - 数据保留策略与配额策略（文档）

---

## 15. 分阶段交付物检查清单（可直接执行）

本节将第 13/14 节的规划落到“可检查、可执行”的清单。每个 Phase **MUST** 完成对应清单项，才能进入下一阶段。

### 15.1 Phase 0 检查清单（生产可用基线）

#### SDK（MUST）

- **实现项**
  - 新增并生效：`maxQueueLength`、`dropPolicy`（至少支持“保 error/web_vital，其余可丢弃”的策略）
  - 新增并生效：`retryPolicy`（指数退避 + jitter + 上限）
  - 新增并生效：`redactQueryKeys`
  - 新增并生效：`maxDepth/maxKeys/maxArrayLength/maxStringLength`
- **测试项（MUST）**
  - `packages/prism-sdk` 增加单测覆盖：
    - 深度/数组裁剪
    - URL query 清洗
    - 队列上限触顶丢弃策略
    - 退避重试不会触发发送风暴（可用 fake timers 验证）
- **文档项（MUST）**
  - `packages/prism-sdk/README.md`：新增所有 options 的说明与默认值

#### 服务端（MUST）

- **实现项**
  - Ingest 限流：至少按 `projectKey`/IP 有明确限制，并返回 429
  - 429 响应体 **SHOULD** 带 `retryAfterMs`（便于客户端退避）

#### 控制台（MUST）

- **可用性**
  - Admin Token 缺失/无效时：页面 **MUST** 给出明确提示（不要仅显示 `HTTP 401/403`）

#### 统一验证命令（MUST）

- 通过：`pnpm -r build && pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`

### 15.2 Phase 1 检查清单（Issue/Grouping）

#### SDK（MUST）

- `error.payload` **MUST** 至少包含：`message` 与尽可能 `stack`
- Web 端 **SHOULD** 补齐：`filename/lineno/colno`

#### 服务端（MUST）

- Prisma migration：新增 `Issue`* 表
- 写入路径：error 事件 **MUST** 生成 fingerprint 并 upsert Issue（同步或异步均可，但必须幂等）
- Admin API **MUST** 新增：
  - `GET /v1/admin/issues`
  - `GET /v1/admin/issues/:id`
- 单测（MUST）：fingerprint 稳定性与聚合计数正确

#### 控制台（MUST）

- 新增 Issues 页（列表+详情），并支持 i18n（zh-CN/zh-TW/en-US）

### 15.3 Phase 2 检查清单（Session/Release Health）

#### SDK（MUST）

- sessionId 策略 **MUST** 文档化并可配置（例如 30min 续期）
- userId **MUST** 为业务显式注入才上报（默认关闭）

#### 服务端（MUST）

- 版本健康度聚合（ReleaseDaily）与会话聚合（Session/SessionStatDaily）至少其一落地
- Admin API **MUST** 提供版本与会话健康度数据（可合并在一个 API）：
  - `GET /v1/admin/releases`（或等价）
  - `GET /v1/admin/sessions`（或等价）

#### 控制台（MUST）

- Release Health 页：版本分布 + 错误会话率 + 回归对比

#### 已实现对照（链接到实际代码/命令）

- **SDK**
  - sessionId provider：`packages/prism-sdk/src/web/session.ts`
  - session 事件：`packages/prism-sdk/src/web/init.ts`、`packages/prism-sdk/src/uni/init.ts`
  - 单测：`packages/prism-sdk/src/web/session.spec.ts`、`packages/prism-sdk/src/core/client.spec.ts`
- **服务端**
  - schema：`apps/prism-server/prisma/schema.prisma`（`PrismSession` / `PrismReleaseDaily`）
  - 写入聚合：`apps/prism-server/src/ingest/ingest.service.ts`
  - 定时聚合：`apps/prism-server/src/jobs/release-daily.service.ts`
  - Admin API：`apps/prism-server/src/admin/admin.controller.ts`、`apps/prism-server/src/admin/admin.service.ts`
  - 单测：`apps/prism-server/src/admin/admin.service.sessions-release.spec.ts`
- **控制台**
  - Sessions：`apps/prism-web/src/views/SessionsPage.vue`
  - Release Health：`apps/prism-web/src/views/ReleaseHealth.vue`

### 15.4 Phase 3 检查清单（性能归因）

#### SDK（MUST）

- 性能采集开关 **MUST** 默认关闭，可按采样比例逐步放量
- 至少补齐一项归因维度：
  - Long Task（PerformanceObserver）或
  - 资源 timing（关键资源耗时/失败）或
  - 网络耗时（fetch/axios）增强

#### 服务端（MUST）

- Web Vitals 聚合 **MUST** 支持 DB 端聚合/预聚合（避免 take 截断带来的统计偏差）

#### 控制台（SHOULD）

- 性能页：多指标趋势 + TopN 视图（慢请求/长任务/资源失败之一）

#### 已实现对照（链接到实际代码/命令）

- **回滚/放量开关（服务端）**
  - `PRISM_INGEST_PERF_ENABLED` / `PRISM_INGEST_PERF_PROJECT_KEYS`
  - 代码：`apps/prism-server/src/ingest/ingest.service.ts`
- **Web Vitals DB 聚合/预聚合**
  - 聚合表：`apps/prism-server/prisma/schema.prisma`（`PrismWebVitalDaily`）
  - 聚合 job：`apps/prism-server/src/jobs/web-vitals-aggregator.service.ts`
  - 单测：`apps/prism-server/src/jobs/web-vitals-aggregator.service.spec.ts`
- **性能看板 TopN**
  - Admin API：`GET /v1/admin/performance/summary`
  - 代码：`apps/prism-server/src/admin/admin.controller.ts`、`apps/prism-server/src/admin/admin.service.ts`
  - 控制台页面：`apps/prism-web/src/views/PerformancePage.vue`
  - Web API client：`apps/prism-web/src/api.ts`（`fetchPerformanceSummary`）

---

## 16. 版本策略与兼容/降级策略（必须遵守）

### 16.1 SDK 版本策略（SemVer）

- SDK **MUST** 使用 SemVer（MAJOR.MINOR.PATCH）
- **MAJOR**：破坏性变更（事件 schema 变更、默认行为变更、配置项语义变更）
- **MINOR**：向后兼容的新功能（新增事件类型/字段、可选配置）
- **PATCH**：向后兼容的 bugfix 与性能优化

### 16.2 契约版本策略（contracts）

- `packages/prism-contracts` 中 OpenAPI `info.version` **MUST** 与服务端发布保持一致（至少同一 MAJOR）
- 对外 API **MUST**：
  - 新增字段：向后兼容（MAY）
  - 删除/重命名字段：必须 MAJOR，并提供迁移说明（MUST）

### 16.3 兼容窗口与迁移机制

- 任何破坏性变更 **MUST** 提供至少一种迁移路径：
  - 双写/双读兼容（短期）或
  - 版本化 endpoint（例如 `/v2/...`）或
  - 配置开关（feature flag）
- 兼容窗口 **SHOULD** 至少覆盖一个业务发版周期（例如 2~4 周），除非安全/合规紧急。

### 16.4 运行时降级（SDK）

- Web 端发送策略 **MUST** 支持降级：
  - beacon 不可用/失败 → fetch(keepalive) → 仅入队等待下次 flush
- 弱网/离线 **SHOULD**：
  - 启用 outbox（Web）
  - 降低 flush 频率与低优先级采样率
- 当服务端返回 429（rate limit）时，SDK **MUST**：
  - 触发退避（Phase 0 的 retryPolicy）
  - 降低低优先级事件发送频率（SHOULD）