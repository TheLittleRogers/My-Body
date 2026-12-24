-- My Body: documento único (metas + registros) em JSONB, linha id=1.
-- Rode uma vez no SQL Editor do Supabase (pode ser o mesmo projeto do
-- Monetts: a tabela é separada e não mistura os dados).
-- O acesso é só pelo servidor (service_role); RLS ligado e sem policies
-- públicas = anon/authenticated não leem nem escrevem nada.

create table if not exists public.mybody_store (
  id integer primary key,
  data jsonb not null default '{"goals":[],"logs":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.mybody_store enable row level security;

insert into public.mybody_store (id, data)
values (1, '{"goals":[],"logs":[]}'::jsonb)
on conflict (id) do nothing;

grant select, insert, update, delete on public.mybody_store to service_role;
