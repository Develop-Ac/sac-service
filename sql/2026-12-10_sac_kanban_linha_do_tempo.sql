-- ============================================================================
-- Atendimentos do SAC (sac_kanban): linha do tempo, notas de devolução
-- vinculadas e avisos de postagem.
--  - sac_kanban_atualizacoes: linha do tempo do atendimento. `postagem` = texto
--    e arquivos de quem atende; `movimento` = troca de etapa (gravada pelo
--    serviço). Apagar o atendimento apaga a linha do tempo (CASCADE).
--  - sac_kanban_imagens.atualizacao_id: postagem dona do arquivo; nulo = anexo
--    da abertura.
--  - sac_kanban."notasDevolucao": notas de devolução vinculadas (jsonb). A
--    coluna "devolutivaSac" fica como está; não há migração de dado.
-- Aplicar MANUALMENTE no Postgres da intranet (banco `intranet`). DDL/DML nunca
-- roda pelo app.
--
-- Sem SQL de sis_permissoes: não há tela nova (/sac/atendimentos já está
-- liberada por 2026-12-05_sac_atendimentos_permissao.sql).
--
-- Colunas em camelCase: as aspas são obrigatórias. Rodar de novo não faz nada
-- (IF NOT EXISTS; o UPDATE só pega regra ainda desligada).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- BLOCO 1 — ANTES de publicar o sac-service. O Prisma do serviço já lista a
-- tabela e as colunas; sem elas a listagem e a gravação de atendimentos quebram.
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sac_kanban_atualizacoes (
  id         serial PRIMARY KEY,
  kanban_id  text NOT NULL REFERENCES sac_kanban(id) ON DELETE CASCADE,
  tipo       varchar(20) NOT NULL CHECK (tipo IN ('postagem', 'movimento')),
  texto      text NOT NULL DEFAULT '',
  autor      varchar(255),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_sac_kanban_atualizacoes_kanban
  ON sac_kanban_atualizacoes (kanban_id);

ALTER TABLE sac_kanban_imagens
  ADD COLUMN IF NOT EXISTS atualizacao_id integer
    REFERENCES sac_kanban_atualizacoes(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ix_sac_kanban_imagens_atualizacao
  ON sac_kanban_imagens (atualizacao_id);

ALTER TABLE sac_kanban
  ADD COLUMN IF NOT EXISTS "notasDevolucao" jsonb;

-- Conferir: 6 colunas da tabela nova + atualizacao_id (integer) + notasDevolucao (jsonb).
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'sac_kanban_atualizacoes'
   OR (table_name = 'sac_kanban_imagens' AND column_name = 'atualizacao_id')
   OR (table_name = 'sac_kanban' AND column_name = 'notasDevolucao')
ORDER BY table_name, ordinal_position;


-- ----------------------------------------------------------------------------
-- BLOCO 2 — DEPOIS do primeiro boot do sac-service novo. É o boot que
-- sincroniza o catálogo e cria as duas regras de postagem, inativas, no
-- avisos-service. Ligar pela tela /avisos/config dá no mesmo.
-- ----------------------------------------------------------------------------

-- Antes (só leitura): duas linhas, ativo = false. Sem linhas = o serviço ainda
-- não subiu; não rodar o UPDATE.
SELECT chave, ativo
FROM avi_regra
WHERE chave IN ('sac.kanban.postagem.quem_abriu', 'sac.kanban.postagem.sac');

UPDATE avi_regra SET ativo = true
WHERE chave IN ('sac.kanban.postagem.quem_abriu', 'sac.kanban.postagem.sac')
  AND ativo = false;

-- Depois: as duas com ativo = true.
SELECT chave, ativo
FROM avi_regra
WHERE chave IN ('sac.kanban.postagem.quem_abriu', 'sac.kanban.postagem.sac');
