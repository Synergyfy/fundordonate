-- CreateTable
CREATE TABLE "dashboard_access_control" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT,
    "updatedByName" TEXT,
    "updatedByEmail" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dashboard_access_control_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_access_states" (
    "surface" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityKey" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dashboard_access_states_pkey" PRIMARY KEY ("surface","entityType","entityKey")
);

-- CreateTable
CREATE TABLE "dashboard_access_audit_logs" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "actorEmail" TEXT,
    "catalogVersion" TEXT NOT NULL,
    "rawChanges" JSONB NOT NULL DEFAULT '[]',
    "effectiveSummary" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dashboard_access_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dashboard_access_audit_logs_version_idx" ON "dashboard_access_audit_logs"("version");

-- CreateIndex
CREATE INDEX "dashboard_access_audit_logs_createdAt_idx" ON "dashboard_access_audit_logs"("createdAt" DESC);

-- Seed the singleton control row. All pages/sections default to enabled, so no
-- state rows are backfilled.
INSERT INTO "dashboard_access_control" ("id", "version", "updatedAt")
VALUES ('singleton', 1, CURRENT_TIMESTAMP);
