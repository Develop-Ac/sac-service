-- ============================================================================
-- Tela nova: /sac/atendimentos — lista de atendimentos do SAC, que substitui o
-- quadro /sac/kanban. Aplicar MANUALMENTE no Postgres da intranet (banco
-- `intranet`). DML nunca roda pelo app.
--
-- Quem já tinha /sac/kanban passa a ter /sac/atendimentos com o mesmo módulo e
-- os mesmos quatro indicadores (visualizar, editar, criar, deletar), linha a
-- linha. As linhas de /sac/kanban ficam; nada é apagado.
--
-- ORDEM: ANTES de publicar o front. Sem o script a tela nova não aparece no
-- menu de ninguém.
-- ============================================================================

-- Passo 1 — de onde partimos (só leitura).
SELECT tela, count(DISTINCT usuario_id) AS usuarios
FROM sis_permissoes
WHERE tela IN ('/sac/kanban', '/sac/atendimentos')
GROUP BY tela;

-- Passo 2 — copiar cada linha de /sac/kanban para /sac/atendimentos.
-- `sis_permissoes` não tem índice único em (usuario_id, tela): a proteção contra
-- duplicata é o NOT EXISTS; rodar de novo insere 0 linhas.
INSERT INTO sis_permissoes (usuario_id, modulo, tela, visualizar, editar, criar, deletar)
SELECT p.usuario_id, p.modulo, '/sac/atendimentos', p.visualizar, p.editar, p.criar, p.deletar
FROM sis_permissoes p
WHERE p.tela = '/sac/kanban'
  AND NOT EXISTS (
    SELECT 1 FROM sis_permissoes n
    WHERE n.usuario_id = p.usuario_id AND n.tela = '/sac/atendimentos'
  );

-- Passo 3 — conferir: as duas telas devem ter o mesmo número de usuários.
SELECT tela, count(DISTINCT usuario_id) AS usuarios
FROM sis_permissoes
WHERE tela IN ('/sac/kanban', '/sac/atendimentos')
GROUP BY tela;
