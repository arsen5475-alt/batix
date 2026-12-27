-- Retour arrière de 2026-12-27_numerotation.sql
-- Le client retombe alors sur le calcul local du numéro (nextNum).

drop trigger if exists trg_factures_protect on public.factures;
drop function if exists public.factures_protect();
drop function if exists public.next_numero(uuid, text, int);
drop table if exists public.document_counters;
