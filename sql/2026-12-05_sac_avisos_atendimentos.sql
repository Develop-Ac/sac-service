-- ============================================================================
-- Avisos do SAC: o link passa de /sac/kanban para /sac/atendimentos e o título
-- troca "solicitação" por "atendimento". Aplicar MANUALMENTE no Postgres da
-- intranet (banco `intranet`). DML nunca roda pelo app.
--
-- Por que precisa: o avisos-service, ao sincronizar o catálogo, só cria a regra
-- que não existe; título e link de regra já gravada em avi_regra não são
-- sobrescritos. Sem este script os avisos seguem abrindo /sac/kanban.
--
-- O título só muda onde ainda é o texto padrão antigo, para não passar por cima
-- de ajuste feito em /avisos/config. Rodar de novo atualiza 0 linhas.
--
-- ORDEM: junto com a publicação do front (/sac/atendimentos precisa existir).
-- ============================================================================

-- Antes (só leitura).
SELECT chave, titulo_template, link_template
FROM avi_regra
WHERE chave IN ('sac.kanban.criado', 'sac.kanban.finalizado');

UPDATE avi_regra SET link_template = '/sac/atendimentos'
WHERE chave IN ('sac.kanban.criado', 'sac.kanban.finalizado')
  AND link_template = '/sac/kanban';

UPDATE avi_regra SET titulo_template = 'Novo atendimento SAC: {titulo}'
WHERE chave = 'sac.kanban.criado'
  AND titulo_template = 'Nova solicitação SAC: {titulo}';

UPDATE avi_regra SET titulo_template = 'Atendimento concluído: {titulo}'
WHERE chave = 'sac.kanban.finalizado'
  AND titulo_template = 'Solicitação concluída: {titulo}';

-- Depois: link /sac/atendimentos nas duas; título novo (ou o ajustado à mão).
SELECT chave, titulo_template, link_template
FROM avi_regra
WHERE chave IN ('sac.kanban.criado', 'sac.kanban.finalizado');
