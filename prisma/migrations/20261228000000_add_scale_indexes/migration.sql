-- Índices declarados no schema.prisma (SCALE-04) que nunca tiveram migration:
-- sem eles, bancos criados por `prisma migrate deploy` fazem seq scan no feed, no pool e nos swipes.
CREATE INDEX IF NOT EXISTS "CandidateProfile_professionId_idx" ON "CandidateProfile"("professionId");
CREATE INDEX IF NOT EXISTS "Job_isActive_expiresAt_idx" ON "Job"("isActive", "expiresAt");
CREATE INDEX IF NOT EXISTS "Swipe_candidateId_idx" ON "Swipe"("candidateId");
CREATE INDEX IF NOT EXISTS "Swipe_jobId_idx" ON "Swipe"("jobId");
