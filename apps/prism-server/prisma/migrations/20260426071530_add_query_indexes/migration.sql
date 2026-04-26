-- 增加常用查询路径索引（Issue/Session/ReleaseDaily）

CREATE INDEX "PrismIssue_projectId_totalCount_idx" ON "PrismIssue" ("projectId", "totalCount");

CREATE INDEX "PrismSession_projectId_env_lastSeenAt_idx" ON "PrismSession" ("projectId", "env", "lastSeenAt");

CREATE INDEX "PrismReleaseDaily_projectId_env_day_idx" ON "PrismReleaseDaily" ("projectId", "env", "day");

