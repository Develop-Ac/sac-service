-- ============================================================================
-- Atendimentos do SAC (sac_kanban): tira o limite de tamanho das colunas de texto.
-- Salvar o atendimento dava erro 500 ("The provided value for the column is too
-- long for the column's type") quando um campo passava do limite da coluna. O
-- telefone, por exemplo, tinha 20 caracteres e a busca da venda traz o celular
-- do cadastro do Celta do jeito que está lá (às vezes dois números no mesmo campo).
-- Aplicar MANUALMENTE no Postgres da intranet (banco `intranet`). DDL nunca
-- roda pelo app.
--
-- ORDEM: pode ser aplicado a qualquer momento, antes ou depois de publicar o
-- sac-service. O erro some assim que o SQL roda, sem publicar nada.
--
-- varchar(n) para text não reescreve a tabela nem mexe nos dados; a troca é
-- imediata. Rodar de novo não faz nada (não sobra coluna com limite).
-- ============================================================================

-- 1. Conferir ANTES: as colunas que têm limite hoje (é uma delas que estourou).
SELECT column_name, character_maximum_length
FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name = 'sac_kanban' AND character_maximum_length IS NOT NULL
ORDER BY column_name;

-- 2. Toda coluna de texto com limite vira text.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'sac_kanban' AND character_maximum_length IS NOT NULL
  LOOP
    EXECUTE format('ALTER TABLE sac_kanban ALTER COLUMN %I TYPE text', c.column_name);
  END LOOP;
END $$;

-- 3. Conferir DEPOIS: nenhuma linha.
SELECT column_name, character_maximum_length
FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name = 'sac_kanban' AND character_maximum_length IS NOT NULL;
