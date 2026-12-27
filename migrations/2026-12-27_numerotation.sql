-- BATIX / FIXAR DEVIS — Numérotation des documents. Additif.
--
-- Objectif : une série de numéros continue, sans doublon et sans trou, par
-- entreprise et par année, comme l'exige l'article 242 nonies A annexe II au CGI.
--
-- Avant : le navigateur calculait "max + 1" sur la liste chargée localement.
-- Trois défauts : au 1er janvier la série repartait au mauvais rang, deux
-- utilisateurs simultanés pouvaient tomber sur le même numéro, et la
-- suppression d'une facture laissait un trou dans la série.

-- 1. Compteurs : une ligne par (entreprise, type de document, année).
create table if not exists public.document_counters (
  company_id uuid not null,
  type       text not null check (type in ('facture','devis','avoir')),
  annee      int  not null,
  dernier    int  not null default 0,
  updated_at timestamptz not null default now(),
  primary key (company_id, type, annee)
);

alter table public.document_counters enable row level security;
-- Aucune policy : la table n'est pas accessible directement depuis le client.
-- Seule la fonction ci-dessous, en security definer, l'incrémente.

-- 2. Attribution atomique du numéro suivant.
create or replace function public.next_numero(
  p_company uuid,
  p_type    text,
  p_annee   int default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_annee  int := coalesce(p_annee, extract(year from current_date)::int);
  v_prefix text;
  v_n      int;
begin
  if p_type not in ('facture','devis','avoir') then
    raise exception 'type de document inconnu: %', p_type;
  end if;

  v_prefix := case p_type
                when 'facture' then 'FAC'
                when 'devis'   then 'DEV'
                when 'avoir'   then 'AV'
              end;

  -- L'upsert verrouille la ligne du compteur : pas de course possible.
  insert into public.document_counters (company_id, type, annee, dernier)
  values (p_company, p_type, v_annee, 1)
  on conflict (company_id, type, annee)
  do update set dernier = public.document_counters.dernier + 1,
                updated_at = now()
  returning dernier into v_n;

  return format('%s-%s-%s', v_prefix, v_annee, lpad(v_n::text, 3, '0'));
end;
$$;

revoke all on function public.next_numero(uuid, text, int) from public;
grant execute on function public.next_numero(uuid, text, int) to authenticated, service_role;

-- 3. Amorçage des compteurs depuis l'existant, pour que les séries en cours
--    continuent sans rupture au lieu de repartir à 001.
insert into public.document_counters (company_id, type, annee, dernier)
select company_id, 'facture',
       substring(numero from 'FAC-(\d{4})-')::int,
       max(substring(numero from 'FAC-\d{4}-(\d+)')::int)
from public.factures where numero ~ '^FAC-\d{4}-\d+$'
group by company_id, substring(numero from 'FAC-(\d{4})-')::int
on conflict (company_id, type, annee)
do update set dernier = greatest(public.document_counters.dernier, excluded.dernier);

insert into public.document_counters (company_id, type, annee, dernier)
select company_id, 'devis',
       substring(numero from 'DEV-(\d{4})-')::int,
       max(substring(numero from 'DEV-\d{4}-(\d+)')::int)
from public.devis where numero ~ '^DEV-\d{4}-\d+$'
group by company_id, substring(numero from 'DEV-(\d{4})-')::int
on conflict (company_id, type, annee)
do update set dernier = greatest(public.document_counters.dernier, excluded.dernier);

-- Ancien format de devis (D2026-0078), encore présent chez certaines entreprises.
insert into public.document_counters (company_id, type, annee, dernier)
select company_id, 'devis',
       substring(numero from '^D(\d{4})-')::int,
       max(substring(numero from '^D\d{4}-(\d+)')::int)
from public.devis where numero ~ '^D\d{4}-\d+$'
group by company_id, substring(numero from '^D(\d{4})-')::int
on conflict (company_id, type, annee)
do update set dernier = greatest(public.document_counters.dernier, excluded.dernier);

-- 4. Une facture émise ne se supprime pas et ne change pas de numéro.
--    Un brouillon reste supprimable ; une facture émise s'annule par un avoir.
create or replace function public.factures_protect()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(old.statut, '') <> 'brouillon' then
      raise exception
        'Facture % déjà émise : suppression interdite. Émettre un avoir pour l''annuler.', old.numero
        using errcode = 'restrict_violation';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and new.numero is distinct from old.numero
     and coalesce(old.statut, '') <> 'brouillon' then
    raise exception
      'Le numéro d''une facture émise ne peut pas être modifié (% -> %).', old.numero, new.numero
      using errcode = 'restrict_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_factures_protect on public.factures;
create trigger trg_factures_protect
  before update or delete on public.factures
  for each row execute function public.factures_protect();
