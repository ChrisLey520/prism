# @prism/server

Prism 观测平台的 Ingest 与管理 API（NestJS + Prisma + **PostgreSQL**）。

## 重要：独立数据库

请使用 **单独数据库**（例如 `observability`）。`prisma db push` 会以本包 schema **覆盖**目标库。

首次创建库（本机 docker-compose 的 Postgres）：

```bash
psql "postgresql://prism:prism_pass@127.0.0.1:5432/postgres" -c "CREATE DATABASE observability;"
```

## 环境变量

| 变量 | 说明 |
|------|------|
| `PRISM_DATABASE_URL` | **必填（生产）**；默认开发值为 `postgresql://prism:prism_pass@127.0.0.1:5433/observability` |
| `PRISM_PORT` | 默认 `3030` |
| `PRISM_ADMIN_TOKEN` | 管理接口 `X-Admin-Token`；未设置则管理接口拒绝 |
| `PRISM_CORS_ORIGIN` | `*` 或未设置时 `origin: true`；否则逗号分隔域名 |
| `PRISM_SEED_PROJECT_KEY` / `PRISM_SEED_INGEST_TOKEN` | `pnpm db:seed` 写入默认项目 |
| `PRISM_EVENT_RETENTION_DAYS` | 事件保留天数，默认 `30`；每日清理 |
| `PRISM_SOURCEMAP_ROOT` | Source map 文件目录，默认 `<cwd>/data/sourcemaps` |
| `PRISM_SOURCEMAP_MAX_BYTES` | 单文件上限，默认 5MB |
| `PRISM_WEBHOOK_ALLOW_HTTP_LOCAL` | 设为 `true` 时告警 Webhook 允许 `http`（仅本地调试） |

## 常用命令

```bash
# 在已创建 observability 库后
pnpm --filter @prism/server db:push   # 建表（勿对主库执行）
pnpm --filter @prism/server db:seed   # 默认项目
pnpm --filter @prism/server dev       # 开发
pnpm --filter @prism/server build     # 编译（含 prisma generate → src/generated/prism-prisma）
```

## 健康检查

- `GET /health` → `{ "ok": true }`

## 功能摘要（v2）

- Ingest：`POST /v1/ingest/batch`（Bearer + projectKey）
- Source map：`POST /v1/sourcemaps`（multipart：`release` + `file`，Bearer 与 ingest 相同）
- 管理：`GET /v1/admin/events`、`GET /v1/admin/events/:id`（符号化堆栈）、`GET /v1/admin/metrics/hourly`、`GET|POST /v1/admin/projects`（列表仅返回 `ingestTokenPreview` 脱敏字段）、`POST .../rotate-token`（返回完整 ingest token）、`GET|POST /v1/admin/alert-rules`
- 定时任务：事件保留、告警规则（企微 / 飞书 / webhook）每分钟评估

契约见 `packages/prism-contracts/openapi/v1.yaml`。

## 相关文档

- **客户端自定义采集（插件）**：[packages/prism-sdk/README.md](../../packages/prism-sdk/README.md)
- **v2 需求规格**：[.cursor/plans/prism-v2-需求规格.md](../../.cursor/plans/prism-v2-需求规格.md)
