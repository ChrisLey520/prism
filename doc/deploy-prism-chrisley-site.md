# Prism 生产部署清单（`prism.chrisley.site`）

本文是 **Prism** 的生产部署“最小可用清单”，覆盖：
- **环境变量**（server/web）
- **数据库**（PostgreSQL）
- **反向代理**（以 Nginx 为例）
- **健康检查**与常见排错

> 约定：服务端容器端口 `3000`，Web 静态站点由反代直接托管（或单独容器托管均可）。

## 1. 必要资源

- 一台可运行 Docker 的 Linux 主机
- 一个 PostgreSQL（推荐独立容器 + 持久化卷）
- 一个域名：`prism.chrisley.site`
- 证书：建议使用 Let’s Encrypt（反代层自动签发/续期）

## 2. 生产环境变量清单

### 2.1 `apps/prism-server`

> 变量名以项目实际实现为准；此处列出部署时常用且需要明确配置的项。

- `PRISM_DATABASE_URL`
  - 例：`postgresql://prism:prism_password@postgres:5432/prism?schema=public`
- `PRISM_ADMIN_TOKEN`
  - 管理台访问 `Admin API` 的 token（通过 `x-admin-token` 传递）
  - 建议：随机长字符串，生产不要与测试复用
- `PRISM_CORS_ORIGIN`
  - 允许的 Web 控制台域名
  - 例：`https://prism.chrisley.site`

#### 性能采集回滚/放量（已实现）

- `PRISM_INGEST_PERF_ENABLED`
  - `true/false`，默认 `false`
  - 作用：控制是否允许写入 `web_vital` / `timing` 事件
- `PRISM_INGEST_PERF_PROJECT_KEYS`
  - 逗号分隔 allowlist，例如：`demo,prod_web`
  - 作用：在全局关闭时，对指定项目逐步放量

### 2.2 `apps/prism-web`（前端构建时注入）

- `VITE_PRISM_API_BASE`
  - 例：`https://prism.chrisley.site`（反代把 `/v1` 转发到 server）
- `VITE_PRISM_ADMIN_TOKEN`
  - 可选：也可不写死在构建产物里，改由运行时在 Settings 页面输入
  - 如果写入：请确保该站点访问控制足够严格（否则等同于把 admin token 暴露给前端）

## 3. Docker Compose（示例）

以下为参考结构（按需调整镜像名/版本/路径）：

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: prism
      POSTGRES_PASSWORD: prism_password
      POSTGRES_DB: prism
    volumes:
      - prism_pgdata:/var/lib/postgresql/data
    restart: unless-stopped

  prism-server:
    image: prism-server:latest
    environment:
      PRISM_DATABASE_URL: postgresql://prism:prism_password@postgres:5432/prism?schema=public
      PRISM_ADMIN_TOKEN: <CHANGE_ME>
      PRISM_CORS_ORIGIN: https://prism.chrisley.site
      PRISM_INGEST_PERF_ENABLED: "false"
      PRISM_INGEST_PERF_PROJECT_KEYS: "prod_web"
    depends_on:
      - postgres
    ports:
      - "3000:3000"
    restart: unless-stopped

volumes:
  prism_pgdata:
```

### 可选：pgAdmin（仅调试）

- 启动：`docker compose --profile ops up -d pgadmin`
- 访问：`http://<host>:5050`

> 说明：Web 静态站点建议交给 Nginx/Traefik/Caddy 托管，避免再起一个“只做静态文件”的容器。

## 4. 反向代理（Nginx 示例）

目标：
- `https://prism.chrisley.site/` → `apps/prism-web` 静态资源
- `https://prism.chrisley.site/v1/...` → `apps/prism-server`（3000）

示例（需自行补证书配置）：

```nginx
server {
  server_name prism.chrisley.site;

  # 静态站点（构建产物 dist）
  root /var/www/prism-web/dist;
  index index.html;

  location / {
    try_files $uri $uri/ /index.html;
  }

  # Admin API + Ingest API
  location /v1/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## 5. 上线前检查清单

- **DB**：`PRISM_DATABASE_URL` 可连通；Postgres 持久化卷已挂载
- **迁移/建表**：已执行 schema 同步（见初始化脚本章节）
- **server**：`GET /health` 返回 200
- **web**：打开控制台页面后，能正常拉取事件列表（配置了 `VITE_PRISM_API_BASE`）
- **CORS**：Web 域名在 `PRISM_CORS_ORIGIN` 允许列表内
- **admin token**：控制台能正常调用 `/v1/admin/...`

## 6. 常见排错

- `401 Invalid credentials`
  - 检查项目 `projectKey` 与 `ingestToken` 是否匹配
- `CORS blocked`
  - 检查 `PRISM_CORS_ORIGIN` 是否包含当前站点 origin
- `perf disabled`
  - 表示当前项目未放量：设置 `PRISM_INGEST_PERF_ENABLED=true` 或把该 `projectKey` 加入 `PRISM_INGEST_PERF_PROJECT_KEYS`

