-- ============================================================================
-- Atendimentos do SAC (sac_kanban): frete de ida e de volta do atendimento.
-- Aplicar MANUALMENTE no Postgres da intranet (banco `intranet`). DDL nunca
-- roda pelo app.
--
-- ORDEM: ANTES de publicar o sac-service. O Prisma do serviço já lista as duas
-- colunas; sem elas a listagem, a criação e a edição de atendimentos quebram.
--
-- Colunas em camelCase: as aspas são obrigatórias. Rodar de novo não faz nada
-- (IF NOT EXISTS).
-- ============================================================================

ALTER TABLE sac_kanban
  ADD COLUMN IF NOT EXISTS "freteIda" varchar(255),
  ADD COLUMN IF NOT EXISTS "freteVolta" varchar(255);

-- Conferir: duas linhas, character varying(255), nullable.
SELECT column_name, data_type, character_maximum_length, is_nullable
FROM information_schema.columns
WHERE table_name = 'sac_kanban' AND column_name IN ('freteIda', 'freteVolta');
