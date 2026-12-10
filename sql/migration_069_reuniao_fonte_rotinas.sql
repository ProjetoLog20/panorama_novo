-- Migration 069: terceira fonte automática pra indicadores da Reunião
-- Resultados — 'rotinas' (% de aderência das Rotinas Financeiras, sempre o
-- consolidado da unidade, sem fonte_chave — ver useReuniaoDados.ts/
-- reuniao-resultados.ts). Rodar no SQL Editor do Supabase.

ALTER TABLE reuniao_resultados_indicadores
  DROP CONSTRAINT IF EXISTS reuniao_resultados_indicadores_fonte_check;
ALTER TABLE reuniao_resultados_indicadores
  ADD CONSTRAINT reuniao_resultados_indicadores_fonte_check
  CHECK (fonte IN ('manual', 'perdas', 'farol_pacote', 'rotinas'));

NOTIFY pgrst, 'reload schema';
