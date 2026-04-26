# Prism 观测 API 镜像（apps/prism-server）。
# 拉 Docker Hub 失败时：docker build --build-arg NODE_IMAGE=<镜像站/内网 node:20-alpine> .
ARG NODE_IMAGE=node:20-alpine
FROM ${NODE_IMAGE} AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# 安装依赖（须含 lockfile，否则 pnpm install --frozen-lockfile 会直接失败）
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/prism-server/package.json ./apps/prism-server/
RUN pnpm install --frozen-lockfile --filter "@prism/server..."

# 构建
FROM deps AS builder
COPY apps/prism-server ./apps/prism-server
COPY tsconfig.base.json ./
RUN pnpm --filter @prism/server build

# 运行时
FROM ${NODE_IMAGE} AS runner
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/prism-server/dist ./apps/prism-server/dist
COPY --from=builder /app/apps/prism-server/node_modules ./apps/prism-server/node_modules
COPY --from=builder /app/apps/prism-server/prisma ./apps/prism-server/prisma
COPY --from=builder /app/apps/prism-server/scripts ./apps/prism-server/scripts

WORKDIR /app/apps/prism-server

# 默认启动 API Server
CMD ["sh", "-c", "npx prisma generate && node ./scripts/copy-generated-to-dist.mjs && node dist/main.js"]

EXPOSE 3030
