-- Contato e responsável pelo atendimento no card de SAC.

ALTER TABLE "sac_kanban"
  ADD COLUMN IF NOT EXISTS "telefone"    TEXT,
  ADD COLUMN IF NOT EXISTS "responsavel" TEXT;
