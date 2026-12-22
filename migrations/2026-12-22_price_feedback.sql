-- Étape 3 IA v2 : journal des prix mémorisés par l'entreprise (« Mémoriser ce prix »). Additif.
create table if not exists public.price_feedback (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.auth_company_id() references public.companies(id) on delete cascade,
  work_key text not null,
  designation text,
  unit text,
  scope text check (scope is null or scope in ('entreprise','client')),
  old_price numeric,
  new_price numeric not null,
  source text,
  confirmed_by uuid default auth.uid(),
  confirmed_at timestamptz not null default now()
);
create index if not exists price_feedback_company_key on public.price_feedback (company_id, work_key);
alter table public.price_feedback enable row level security;
drop policy if exists p_price_feedback_all on public.price_feedback;
create policy p_price_feedback_all on public.price_feedback for all to authenticated
  using (company_id = public.auth_company_id()) with check (company_id = public.auth_company_id());
