# Release：@prism/sdk 发布流程（规划）

> 当前仓库默认 `@prism/sdk` 仍处于私有/内部阶段。下面流程用于未来对外发布。

## 1. 版本与变更记录（Changelog）

- 版本号采用 semver：`major.minor.patch`
- 每次发布前更新 `packages/prism-sdk/CHANGELOG.md`
  - 记录新增能力、修复点、潜在破坏性变更

## 2. 构建与验证

```bash
pnpm -C packages/prism-sdk test
pnpm -C packages/prism-sdk build
pnpm -C apps/prism-server test
pnpm -C apps/prism-web typecheck && pnpm -C apps/prism-web build
pnpm test:e2e
```

## 3. 打 Tag（建议）

- Tag 形式：`sdk/vX.Y.Z`
- 示例：

```bash
git tag -a "sdk/v0.1.0" -m "sdk v0.1.0"
```

## 4. 发布到 npm（pnpm）

前置：
- `packages/prism-sdk/package.json` 的 `name`、`version` 正确
- `private` 为 `false`
- 已登录 npm（或公司 registry）

```bash
pnpm -C packages/prism-sdk publish --access public
```

## 5. 回滚策略

- npm：发布不可删除时用 `dist-tag` 或发一个补丁版本回滚
- 线上：SDK 通过开关默认关闭新采集能力，灰度放量（已有 `PRISM_INGEST_PERF_*`）

