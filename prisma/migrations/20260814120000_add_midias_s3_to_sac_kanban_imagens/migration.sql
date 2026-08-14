-- Anexos do SAC passam a viver no bucket MinIO (imagem, áudio e vídeo).
-- A coluna "imagem" continua existindo: guarda a key do objeto quando storage = 's3'
-- e o base64/URL bruto nos registros legados.

ALTER TABLE "sac_kanban_imagens"
  ADD COLUMN IF NOT EXISTS "storage"   TEXT NOT NULL DEFAULT 'base64',
  ADD COLUMN IF NOT EXISTS "tipo"      TEXT NOT NULL DEFAULT 'imagem',
  ADD COLUMN IF NOT EXISTS "mime_type" TEXT,
  ADD COLUMN IF NOT EXISTS "nome"      TEXT,
  ADD COLUMN IF NOT EXISTS "tamanho"   INTEGER,
  ADD COLUMN IF NOT EXISTS "bucket"    TEXT;

-- Registros antigos são todos base64 de imagem; o DEFAULT já cobre,
-- mas deixamos explícito para linhas gravadas antes de um eventual rollback.
UPDATE "sac_kanban_imagens"
   SET "storage" = 'base64', "tipo" = 'imagem'
 WHERE "storage" IS NULL OR "storage" = '';

CREATE INDEX IF NOT EXISTS "ix_sac_kanban_imagens_kanban"
  ON "sac_kanban_imagens" ("kanban_id");
