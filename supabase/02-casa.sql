-- Lesbonomia — 02: casa compartilhada (contas da casa entre quem mora junto)
-- Rode depois do 01-dados.sql. Pode rodar de novo sem problema.

create table if not exists public.casas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (char_length(nome) between 1 and 60),
  criado_por uuid not null default auth.uid() references auth.users (id) on delete cascade,
  criado_em  timestamptz not null default now()
);

create table if not exists public.casa_membros (
  casa_id uuid not null references public.casas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  email   text,
  nome    text check (char_length(nome) <= 40),
  papel   text not null default 'membro' check (papel in ('dono', 'membro')),
  primary key (casa_id, user_id)
);
create index if not exists casa_membros_user_idx on public.casa_membros (user_id);

create table if not exists public.casa_dados (
  casa_id        uuid primary key references public.casas (id) on delete cascade,
  conteudo       jsonb not null default '{}'::jsonb,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null
);

-- "Sou membro desta casa?" (security definer para a RLS não entrar em loop)
create or replace function public.sou_membro(c uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.casa_membros m
    where m.casa_id = c and m.user_id = (select auth.uid())
  );
$$;

-- RLS
alter table public.casas enable row level security;
alter table public.casa_membros enable row level security;
alter table public.casa_dados enable row level security;

revoke all on table public.casas, public.casa_membros, public.casa_dados from anon, public;
revoke all on table public.casas, public.casa_membros, public.casa_dados from authenticated;
grant select on table public.casas to authenticated;
grant select on table public.casa_membros to authenticated;
grant update (nome) on table public.casa_membros to authenticated;   -- só o próprio nome (papel não!)
grant select on table public.casa_dados to authenticated;
grant update (conteudo, atualizado_em, atualizado_por) on table public.casa_dados to authenticated;

drop policy if exists "casas: membros veem" on public.casas;
drop policy if exists "membros: membros veem" on public.casa_membros;
drop policy if exists "membros: mudar o proprio nome" on public.casa_membros;
drop policy if exists "casa_dados: membros veem" on public.casa_dados;
drop policy if exists "casa_dados: membros alteram" on public.casa_dados;

create policy "casas: membros veem" on public.casas
  for select to authenticated using (public.sou_membro(id));
create policy "membros: membros veem" on public.casa_membros
  for select to authenticated using (public.sou_membro(casa_id));
create policy "membros: mudar o proprio nome" on public.casa_membros
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "casa_dados: membros veem" on public.casa_dados
  for select to authenticated using (public.sou_membro(casa_id));
create policy "casa_dados: membros alteram" on public.casa_dados
  for update to authenticated using (public.sou_membro(casa_id))
  with check (public.sou_membro(casa_id) and (atualizado_por is null or atualizado_por = (select auth.uid())));
-- Criar casa, entrar e sair só pelas funções abaixo (não há política de insert/delete).

-- Criar casa: quem cria vira "dono".
create or replace function public.criar_casa(nome text, meu_nome text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := auth.uid();
  meu_email text;
  nova uuid;
begin
  if eu is null then raise exception 'precisa estar logada'; end if;
  if coalesce(trim(criar_casa.nome), '') = '' then raise exception 'nome obrigatório'; end if;
  select u.email into meu_email from auth.users u where u.id = eu;
  insert into public.casas (nome, criado_por) values (left(trim(criar_casa.nome), 60), eu) returning id into nova;
  insert into public.casa_membros (casa_id, user_id, email, nome, papel)
    values (nova, eu, meu_email, left(coalesce(nullif(trim(meu_nome), ''), split_part(meu_email, '@', 1)), 40), 'dono');
  insert into public.casa_dados (casa_id, conteudo, atualizado_por) values (nova, '{}'::jsonb, eu);
  return nova;
end;
$$;

-- Convidar: qualquer membro adiciona uma pessoa que já tem conta.
-- Retorna 'ok', 'ja_membro' ou 'nao_encontrado'.
create or replace function public.adicionar_membro(c uuid, email text, nome text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  pessoa uuid;
  email_achado text;
begin
  if auth.uid() is null or not public.sou_membro(c) then raise exception 'sem permissão'; end if;
  select u.id, u.email into pessoa, email_achado from auth.users u
    where lower(u.email) = lower(trim(adicionar_membro.email)) limit 1;
  if pessoa is null then return 'nao_encontrado'; end if;
  if exists (select 1 from public.casa_membros m where m.casa_id = c and m.user_id = pessoa) then return 'ja_membro'; end if;
  insert into public.casa_membros (casa_id, user_id, email, nome, papel)
    values (c, pessoa, email_achado, left(coalesce(nullif(trim(adicionar_membro.nome), ''), split_part(email_achado, '@', 1)), 40), 'membro');
  return 'ok';
end;
$$;

-- Remover: só o dono, e o dono não remove a si mesmo. Retorna 'ok' ou 'nao_pode'.
create or replace function public.remover_membro(c uuid, pessoa uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'sem permissão'; end if;
  if not exists (select 1 from public.casa_membros m where m.casa_id = c and m.user_id = auth.uid() and m.papel = 'dono') then
    return 'nao_pode';
  end if;
  if pessoa = auth.uid() then return 'nao_pode'; end if;
  delete from public.casa_membros m where m.casa_id = c and m.user_id = pessoa;
  return 'ok';
end;
$$;

revoke all on function public.sou_membro(uuid) from public, anon;
revoke all on function public.criar_casa(text, text) from public, anon;
revoke all on function public.adicionar_membro(uuid, text, text) from public, anon;
revoke all on function public.remover_membro(uuid, uuid) from public, anon;
grant execute on function public.sou_membro(uuid) to authenticated;
grant execute on function public.criar_casa(text, text) to authenticated;
grant execute on function public.adicionar_membro(uuid, text, text) to authenticated;
grant execute on function public.remover_membro(uuid, uuid) to authenticated;

-- Arquivos das contas: bucket privado "casa"; pasta = id da casa; só membros; até 10 MB; PDF e imagens.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('casa', 'casa', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.pode_arquivo_casa(caminho text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.casa_membros m
    where m.user_id = (select auth.uid())
      and m.casa_id::text = (storage.foldername(caminho))[1]
  );
$$;
revoke all on function public.pode_arquivo_casa(text) from public, anon;
grant execute on function public.pode_arquivo_casa(text) to authenticated;

drop policy if exists "casa arquivos: membros veem" on storage.objects;
drop policy if exists "casa arquivos: membros enviam" on storage.objects;
drop policy if exists "casa arquivos: membros alteram" on storage.objects;
drop policy if exists "casa arquivos: membros apagam" on storage.objects;

create policy "casa arquivos: membros veem" on storage.objects
  for select to authenticated using (bucket_id = 'casa' and public.pode_arquivo_casa(name));
create policy "casa arquivos: membros enviam" on storage.objects
  for insert to authenticated with check (bucket_id = 'casa' and public.pode_arquivo_casa(name));
create policy "casa arquivos: membros alteram" on storage.objects
  for update to authenticated using (bucket_id = 'casa' and public.pode_arquivo_casa(name))
  with check (bucket_id = 'casa' and public.pode_arquivo_casa(name));
create policy "casa arquivos: membros apagam" on storage.objects
  for delete to authenticated using (bucket_id = 'casa' and public.pode_arquivo_casa(name));
