# @prism/web

Prism 观测控制台（Vue 3 + Vite + Naive UI）。

## 环境变量（`.env`）

```
VITE_PRISM_API=/api
VITE_PRISM_ADMIN_TOKEN=与 PRISM_ADMIN_TOKEN 一致
```

开发时 Vite 将 `/api` 代理到 `http://127.0.0.1:3030`（可用 `VITE_PRISM_API_PROXY` 覆盖）。

```bash
pnpm --filter @prism/web dev
```

默认端口 `5174`。

## 相关文档

- **SDK 与客户端插件开发**：[packages/prism-sdk/README.md](../../packages/prism-sdk/README.md)（含插件开发指南、事件类型与接入方式）。
