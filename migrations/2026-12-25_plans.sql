-- BATIX PLAN V1.1 : plans de relevé de chantier, par entreprise. Additif.
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.auth_company_id() references public.companies(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  nom text not null default 'Plan sans titre',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists plans_company on public.plans (company_id, updated_at desc);
alter table public.plans enable row level security;
drop policy if exists p_plans_all on public.plans;
create policy p_plans_all on public.plans for all to authenticated
  using (company_id = public.auth_company_id()) with check (company_id = public.auth_company_id());
