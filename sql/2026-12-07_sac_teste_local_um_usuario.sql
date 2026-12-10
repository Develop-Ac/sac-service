-- ============================================================================
-- PROVISÓRIO, só para o teste local da tela /sac/atendimentos antes do deploy.
-- Aplicar MANUALMENTE no Postgres da intranet (banco `intranet`).
--
-- Libera a tela nova para UM usuário (pelo código de login) e cria as duas
-- colunas que o sac-service novo lê. Ninguém perde acesso: nada é apagado nem
-- alterado, só inserido. Os outros usuários seguem só com /sac/kanban.
--
-- Não substitui os scripts oficiais. No deploy rodam normalmente
-- 2026-12-05_sac_atendimentos_permissao.sql (pula quem já tem a tela) e
-- 2026-12-05_sac_kanban_venda_celta.sql (não faz nada se as colunas existem).
--
-- TROQUE o código '159' abaixo (3 lugares) se o seu login for outro.
-- ============================================================================

-- Passo 1 — conferir quem é o usuário e o que ele já tem no SAC (só leitura).
SELECT u.codigo, u.nome, p.tela, p.visualizar, p.editar, p.criar, p.deletar
FROM sis_usuarios u
LEFT JOIN sis_permissoes p ON p.usuario_id = u.id::text AND p.tela LIKE '/sac/%'
WHERE u.codigo = '159';

-- Passo 2 — garantir /sac/kanban para o usuário (insere só se ele não tiver).
INSERT INTO sis_permissoes (usuario_id, modulo, tela, visualizar, editar, criar, deletar)
SELECT u.id::text, 'Sac', '/sac/kanban', true, true, true, false
FROM sis_usuarios u
WHERE u.codigo = '159'
  AND NOT EXISTS (
    SELECT 1 FROM sis_permissoes n WHERE n.usuario_id = u.id::text AND n.tela = '/sac/kanban'
  );

-- Passo 3 — criar /sac/atendimentos para o mesmo usuário, com os mesmos
-- indicadores da linha de /sac/kanban dele. Rodar de novo insere 0 linhas.
INSERT INTO sis_permissoes (usuario_id, modulo, tela, visualizar, editar, criar, deletar)
SELECT p.usuario_id, p.modulo, '/sac/atendimentos', p.visualizar, p.editar, p.criar, p.deletar
FROM sis_permissoes p
JOIN sis_usuarios u ON u.id::text = p.usuario_id
WHERE u.codigo = '159'
  AND p.tela = '/sac/kanban'
  AND NOT EXISTS (
    SELECT 1 FROM sis_permissoes n WHERE n.usuario_id = p.usuario_id AND n.tela = '/sac/atendimentos'
  );

-- Passo 4 — colunas que o sac-service novo lê (vazias, aceitam nulo). O serviço
-- que está no ar hoje não enxerga colunas a mais: nada muda para ele.
ALTER TABLE sac_kanban
  ADD COLUMN IF NOT EXISTS "dataVenda" date,
  ADD COLUMN IF NOT EXISTS "itensReclamados" jsonb;

-- Passo 5 — conferir: /sac/atendimentos deve ter 1 usuário e /sac/kanban os de antes.
SELECT tela, count(DISTINCT usuario_id) AS usuarios
FROM sis_permissoes
WHERE tela IN ('/sac/kanban', '/sac/atendimentos')
GROUP BY tela;

-- Para desfazer a liberação provisória (opcional; o script oficial convive com ela):
-- DELETE FROM sis_permissoes
-- WHERE tela = '/sac/atendimentos'
--   AND usuario_id = (SELECT id::text FROM sis_usuarios WHERE codigo = '159');
