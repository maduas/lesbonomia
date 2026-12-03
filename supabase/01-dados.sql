-- Lesbonomia — 01: dados pessoais de cada usuária
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run. Pode rodar de novo sem problema.

create table if not exists public.dados (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  conteudo      jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

-- Segurança: RLS ligada; cada pessoa só lê e grava a própria linha.
alter table public.dados enable row level security;

-- Ninguém sem login (anon) acessa nada.
revoke all on table public.dados from anon;
revoke all on table public.dados from public;
grant select, insert, update, delete on table public.dados to authenticated;

drop policy if exists "dados: ler a propria linha" on public.dados;
drop policy if exists "dados: criar a propria linha" on public.dados;
drop policy if exists "dados: alterar a propria linha" on public.dados;
drop policy if exists "dados: apagar a propria linha" on public.dados;

create policy "dados: ler a propria linha" on public.dados
  for select to authenticated using (user_id = (select auth.uid()));
create policy "dados: criar a propria linha" on public.dados
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "dados: alterar a propria linha" on public.dados
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dados: apagar a propria linha" on public.dados
  for delete to authenticated using (user_id = (select auth.uid()));
