-- CreateTable
CREATE TABLE "PrismIssue" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "lastEventId" TEXT,

    CONSTRAINT "PrismIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrismIssue_projectId_lastSeenAt_idx" ON "PrismIssue"("projectId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "PrismIssue_projectId_status_lastSeenAt_idx" ON "PrismIssue"("projectId", "status", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "PrismIssue_projectId_fingerprint_key" ON "PrismIssue"("projectId", "fingerprint");

-- AddForeignKey
ALTER TABLE "PrismIssue" ADD CONSTRAINT "PrismIssue_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "PrismProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
