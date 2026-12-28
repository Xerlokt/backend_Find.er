-- Distingue vaga desativada pelo cron de expiração ('EXPIRED') da desativada pelo recrutador ('MANUAL'):
-- só a primeira volta a ficar ativa ao mover expiresAt para o futuro. Linhas existentes ficam NULL (legado:
-- nunca reativam sozinhas, o lado seguro).
ALTER TABLE "Job" ADD COLUMN "deactivationReason" TEXT;
