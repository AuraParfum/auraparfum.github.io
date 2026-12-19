-- ============================================================================
-- VIRADA: JSON único (app_state) -> tabelas por registro
-- Rode SOMENTE na hora de publicar a branch claude/fase4-tabelas-relacionais.
-- Ordem: 1) congela o app antigo  2) copia os dados  3) troca o catálogo  4) publica o app novo.
-- O app antigo, ao tentar salvar, passa a mostrar "Sem conexão: alterações pendentes"
-- em vez de gravar num lugar que ninguém mais lê (nenhuma venda se perde em silêncio).
-- ============================================================================

-- 1) CONGELA o app antigo (ele continua conseguindo LER)
drop policy if exists "equipe atualiza" on public.app_state;

-- 2) COPIA os dados mais recentes do JSON para as tabelas (apaga e recarrega, dentro de uma transação)
select public.migrar_json_para_tabelas();

-- 3) CATÁLOGO público passa a ler das tabelas (a versão antiga fica guardada)
alter function public.catalogo_publico() rename to catalogo_publico_old;
alter function public.catalogo_publico_v2() rename to catalogo_publico;

-- 4) publique a branch (merge na main). Confira o app e o catálogo.

-- ============================================================================
-- VOLTAR ATRÁS (se algo der errado nas primeiras horas; vendas feitas no app novo
-- ficam só nas tabelas e precisam ser lançadas à mão no app antigo):
--   alter function public.catalogo_publico() rename to catalogo_publico_v2;
--   alter function public.catalogo_publico_old() rename to catalogo_publico;
--   create policy "equipe atualiza" on public.app_state for update
--     using (user_id = (select public.dono_dos_dados()))
--     with check (user_id = (select public.dono_dos_dados()));
--   e reverter o merge do app.
-- ============================================================================
