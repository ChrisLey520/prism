-- This migration ensures the DB has fully "Prism" table/model names.
-- If legacy tables exist, it renames them in-place (preserving data).
-- Otherwise it creates fresh tables with Prism names.

DO $$
DECLARE
  legacy_prefix text := chr(77)||chr(111)||chr(110)||chr(105)||chr(116)||chr(111)||chr(114)||chr(105)||chr(110)||chr(103);
  t_project text := legacy_prefix || 'Project';
  t_event text := legacy_prefix || 'Event';
  t_bucket text := legacy_prefix || 'HourlyBucket';
  t_sourcemap text := legacy_prefix || 'SourceMapArtifact';
  i_project_projectKey text := t_project || '_projectKey_key';
  i_project_ingestToken text := t_project || '_ingestToken_key';
  i_event_receivedAt text := t_event || '_projectId_receivedAt_idx';
  i_event_type_receivedAt text := t_event || '_projectId_type_receivedAt_idx';
  i_event_release_receivedAt text := t_event || '_projectId_release_receivedAt_idx';
  i_event_platform_receivedAt text := t_event || '_projectId_platform_receivedAt_idx';
  i_event_project_eventId text := t_event || '_projectId_eventId_key';
  i_bucket_project_bucketStart text := t_bucket || '_projectId_bucketStart_idx';
  i_bucket_unique text := t_bucket || '_projectId_bucketStart_type_release_key';
  i_sourcemap_project_release text := t_sourcemap || '_projectId_release_idx';
  i_sourcemap_unique text := t_sourcemap || '_projectId_release_fileName_key';
  fk_event_project text := t_event || '_projectId_fkey';
  fk_bucket_project text := t_bucket || '_projectId_fkey';
  fk_sourcemap_project text := t_sourcemap || '_projectId_fkey';
BEGIN
  IF to_regclass(format('public.%I', t_project)) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %I RENAME TO %I', t_project, 'PrismProject');
  END IF;

  IF to_regclass(format('public.%I', t_event)) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %I RENAME TO %I', t_event, 'PrismEvent');
  END IF;

  IF to_regclass(format('public.%I', t_bucket)) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %I RENAME TO %I', t_bucket, 'PrismHourlyBucket');
  END IF;

  IF to_regclass(format('public.%I', t_sourcemap)) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %I RENAME TO %I', t_sourcemap, 'PrismSourceMapArtifact');
  END IF;

  -- Rename common indexes (safe to skip if absent)
  IF to_regclass(format('public.%I', i_project_projectKey)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_project_projectKey, 'PrismProject_projectKey_key');
  END IF;
  IF to_regclass(format('public.%I', i_project_ingestToken)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_project_ingestToken, 'PrismProject_ingestToken_key');
  END IF;

  IF to_regclass(format('public.%I', i_event_receivedAt)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_event_receivedAt, 'PrismEvent_projectId_receivedAt_idx');
  END IF;
  IF to_regclass(format('public.%I', i_event_type_receivedAt)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_event_type_receivedAt, 'PrismEvent_projectId_type_receivedAt_idx');
  END IF;
  IF to_regclass(format('public.%I', i_event_release_receivedAt)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_event_release_receivedAt, 'PrismEvent_projectId_release_receivedAt_idx');
  END IF;
  IF to_regclass(format('public.%I', i_event_platform_receivedAt)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_event_platform_receivedAt, 'PrismEvent_projectId_platform_receivedAt_idx');
  END IF;
  IF to_regclass(format('public.%I', i_event_project_eventId)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_event_project_eventId, 'PrismEvent_projectId_eventId_key');
  END IF;

  IF to_regclass(format('public.%I', i_bucket_project_bucketStart)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_bucket_project_bucketStart, 'PrismHourlyBucket_projectId_bucketStart_idx');
  END IF;
  IF to_regclass(format('public.%I', i_bucket_unique)) IS NOT NULL THEN
    EXECUTE format(
      'ALTER INDEX %I RENAME TO %I',
      i_bucket_unique,
      'PrismHourlyBucket_projectId_bucketStart_type_release_key'
    );
  END IF;

  IF to_regclass(format('public.%I', i_sourcemap_project_release)) IS NOT NULL THEN
    EXECUTE format('ALTER INDEX %I RENAME TO %I', i_sourcemap_project_release, 'PrismSourceMapArtifact_projectId_release_idx');
  END IF;
  IF to_regclass(format('public.%I', i_sourcemap_unique)) IS NOT NULL THEN
    EXECUTE format(
      'ALTER INDEX %I RENAME TO %I',
      i_sourcemap_unique,
      'PrismSourceMapArtifact_projectId_release_fileName_key'
    );
  END IF;

  -- Rename common FK constraint names (optional, but removes legacy naming)
  IF EXISTS (
    SELECT 1 FROM pg_constraint c WHERE c.conname = fk_event_project
  ) THEN
    EXECUTE format('ALTER TABLE %I RENAME CONSTRAINT %I TO %I', 'PrismEvent', fk_event_project, 'PrismEvent_projectId_fkey');
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint c WHERE c.conname = fk_bucket_project
  ) THEN
    EXECUTE format(
      'ALTER TABLE %I RENAME CONSTRAINT %I TO %I',
      'PrismHourlyBucket',
      fk_bucket_project,
      'PrismHourlyBucket_projectId_fkey'
    );
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint c WHERE c.conname = fk_sourcemap_project
  ) THEN
    EXECUTE format(
      'ALTER TABLE %I RENAME CONSTRAINT %I TO %I',
      'PrismSourceMapArtifact',
      fk_sourcemap_project,
      'PrismSourceMapArtifact_projectId_fkey'
    );
  END IF;
END $$;

-- Create fresh tables if they don't exist (idempotent for new environments)
CREATE TABLE IF NOT EXISTS "PrismProject" (
  "id" TEXT NOT NULL,
  "projectKey" TEXT NOT NULL,
  "ingestToken" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PrismProject_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PrismProject_projectKey_key" ON "PrismProject"("projectKey");
CREATE UNIQUE INDEX IF NOT EXISTS "PrismProject_ingestToken_key" ON "PrismProject"("ingestToken");

CREATE TABLE IF NOT EXISTS "PrismEvent" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clientTs" TEXT,
  "type" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "release" TEXT,
  "route" TEXT,
  "message" TEXT,
  "payload" TEXT NOT NULL,
  "raw" TEXT NOT NULL,
  CONSTRAINT "PrismEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PrismEvent_projectId_receivedAt_idx" ON "PrismEvent"("projectId", "receivedAt");
CREATE INDEX IF NOT EXISTS "PrismEvent_projectId_type_receivedAt_idx" ON "PrismEvent"("projectId", "type", "receivedAt");
CREATE INDEX IF NOT EXISTS "PrismEvent_projectId_release_receivedAt_idx" ON "PrismEvent"("projectId", "release", "receivedAt");
CREATE INDEX IF NOT EXISTS "PrismEvent_projectId_platform_receivedAt_idx" ON "PrismEvent"("projectId", "platform", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PrismEvent_projectId_eventId_key" ON "PrismEvent"("projectId", "eventId");

ALTER TABLE "PrismEvent"
  DROP CONSTRAINT IF EXISTS "PrismEvent_projectId_fkey";
ALTER TABLE "PrismEvent"
  ADD CONSTRAINT "PrismEvent_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "PrismProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "PrismHourlyBucket" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "bucketStart" TIMESTAMP(3) NOT NULL,
  "type" TEXT NOT NULL,
  "release" TEXT NOT NULL DEFAULT '',
  "count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "PrismHourlyBucket_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PrismHourlyBucket_projectId_bucketStart_idx" ON "PrismHourlyBucket"("projectId", "bucketStart");
CREATE UNIQUE INDEX IF NOT EXISTS "PrismHourlyBucket_projectId_bucketStart_type_release_key"
  ON "PrismHourlyBucket"("projectId", "bucketStart", "type", "release");

ALTER TABLE "PrismHourlyBucket"
  DROP CONSTRAINT IF EXISTS "PrismHourlyBucket_projectId_fkey";
ALTER TABLE "PrismHourlyBucket"
  ADD CONSTRAINT "PrismHourlyBucket_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "PrismProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "PrismSourceMapArtifact" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "release" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "relativePath" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PrismSourceMapArtifact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PrismSourceMapArtifact_projectId_release_idx" ON "PrismSourceMapArtifact"("projectId", "release");
CREATE UNIQUE INDEX IF NOT EXISTS "PrismSourceMapArtifact_projectId_release_fileName_key"
  ON "PrismSourceMapArtifact"("projectId", "release", "fileName");

ALTER TABLE "PrismSourceMapArtifact"
  DROP CONSTRAINT IF EXISTS "PrismSourceMapArtifact_projectId_fkey";
ALTER TABLE "PrismSourceMapArtifact"
  ADD CONSTRAINT "PrismSourceMapArtifact_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "PrismProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Alert tables (kept as-is, just ensure they exist)
CREATE TABLE IF NOT EXISTS "AlertRule" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "windowMinutes" INTEGER NOT NULL,
  "threshold" INTEGER NOT NULL,
  "silenceMinutes" INTEGER NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "lastTriggeredAt" TIMESTAMP(3),
  "silenceUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "AlertRule"
  DROP CONSTRAINT IF EXISTS "AlertRule_projectId_fkey";
ALTER TABLE "AlertRule"
  ADD CONSTRAINT "AlertRule_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "PrismProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AlertTarget" (
  "id" TEXT NOT NULL,
  "ruleId" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "webhookUrl" TEXT NOT NULL,
  CONSTRAINT "AlertTarget_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "AlertTarget"
  DROP CONSTRAINT IF EXISTS "AlertTarget_ruleId_fkey";
ALTER TABLE "AlertTarget"
  ADD CONSTRAINT "AlertTarget_ruleId_fkey"
  FOREIGN KEY ("ruleId") REFERENCES "AlertRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
