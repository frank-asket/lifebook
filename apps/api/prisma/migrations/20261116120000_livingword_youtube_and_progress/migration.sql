-- AlterTable
ALTER TABLE "Sermon" ADD COLUMN     "channelId" TEXT,
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'direct',
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TeachingProgress" (
    "userId" TEXT NOT NULL,
    "sermonId" TEXT NOT NULL,
    "positionSeconds" INTEGER NOT NULL DEFAULT 0,
    "durationSeconds" INTEGER,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeachingProgress_pkey" PRIMARY KEY ("userId","sermonId")
);

-- CreateIndex
CREATE INDEX "TeachingProgress_userId_updatedAt_idx" ON "TeachingProgress"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Sermon_provider_externalId_key" ON "Sermon"("provider", "externalId");

-- AddForeignKey
ALTER TABLE "TeachingProgress" ADD CONSTRAINT "TeachingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingProgress" ADD CONSTRAINT "TeachingProgress_sermonId_fkey" FOREIGN KEY ("sermonId") REFERENCES "Sermon"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- API uses the database owner; public Supabase API roles receive no row policies.
ALTER TABLE "TeachingProgress" ENABLE ROW LEVEL SECURITY;
