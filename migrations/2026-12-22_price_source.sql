-- Étape 1 IA v2 : source du prix par ligne. Additif, nul par défaut : les anciens devis ne sont pas réécrits.
alter table public.devis_lignes add column if not exists price_source text
  check (price_source is null or price_source in ('user','library','history','ai'));
comment on column public.devis_lignes.price_source is 'Origine du prix : user | library | history | ai ; null = inconnue (lignes antérieures)';
