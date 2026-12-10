-- ============================================================================
-- Atendimentos do SAC (sac_kanban): data da venda do Celta e itens reclamados.
-- "dataVenda" guarda a data da venda (empresa 3) usada no atendimento;
-- "itensReclamados" guarda a lista de itens reclamados (jsonb) que monta o
-- texto do atendimento.
-- Aplicar MANUALMENTE no Postgres da intranet (banco `intranet`). DDL nunca
-- roda pelo app.
--
-- ORDEM: ANTES de publicar o sac-service. O Prisma do serviço já lista as duas
-- colunas; sem elas a listagem, a criação e a edição de atendimentos quebram.
--
-- Sem SQL de sis_permissoes: não há tela nova (/sac/atendimentos já está
-- liberada por 2026-12-05_sac_atendimentos_permissao.sql).
--
-- Colunas em camelCase: as aspas são obrigatórias. Rodar de novo não faz nada
-- (IF NOT EXISTS).
-- ============================================================================

ALTER TABLE sac_kanban
  ADD COLUMN IF NOT EXISTS "dataVenda" date,
  ADD COLUMN IF NOT EXISTS "itensReclamados" jsonb;

-- Conferir: duas linhas, date e jsonb, nullable.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'sac_kanban' AND column_name IN ('dataVenda', 'itensReclamados');
