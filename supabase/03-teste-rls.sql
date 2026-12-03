-- Lesbonomia — 03: teste das regras de segurança (RLS) com 3 usuárias fictícias:
-- dono, convidado e estranho (+ visitante sem login).
-- Tudo roda dentro de uma transação que termina em ROLLBACK: nada fica gravado.
-- Rode depois do 01 e do 02. Se algo estiver errado, aparece um erro "FALHA: ...".
-- No fim deve aparecer "TODOS OS TESTES PASSARAM".

begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'dono.teste@exemplo.invalid'),
  ('00000000-0000-4000-8000-00000000000b', 'convidado.teste@exemplo.invalid'),
  ('00000000-0000-4000-8000-00000000000c', 'estranho.teste@exemplo.invalid');

-- ================= DONO =================
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';

insert into public.dados (conteudo) values ('{"teste":"dono"}');
select set_config('teste.casa', public.criar_casa('Casa de teste', 'Dono')::text, true);

do $$
declare casa uuid := current_setting('teste.casa')::uuid; n int;
begin
  select count(*) into n from public.dados; assert n = 1, 'FALHA: dono deveria ver a própria linha';
  assert public.adicionar_membro(casa, 'CONVIDADO.teste@exemplo.invalid', 'Convidado') = 'ok', 'FALHA: convite';
  assert public.adicionar_membro(casa, 'ninguem@exemplo.invalid', 'X') = 'nao_encontrado', 'FALHA: deveria ser nao_encontrado';
  assert public.adicionar_membro(casa, 'convidado.teste@exemplo.invalid', 'C') = 'ja_membro', 'FALHA: deveria ser ja_membro';
  select count(*) into n from public.casa_membros where casa_id = casa; assert n = 2, 'FALHA: casa deveria ter 2 membros';
  insert into storage.objects (bucket_id, name) values ('casa', casa::text || '/2026-12/luz.pdf');
  raise notice 'OK dono: criou casa, convidou, enviou arquivo';
end $$;

-- ================= CONVIDADO =================
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';

do $$
declare casa uuid := current_setting('teste.casa')::uuid; n int;
begin
  select count(*) into n from public.dados; assert n = 0, 'FALHA: convidado viu dados pessoais de outra pessoa';
  update public.dados set conteudo = '{}' where user_id = '00000000-0000-4000-8000-00000000000a';
  get diagnostics n = row_count; assert n = 0, 'FALHA: convidado alterou dados de outra pessoa';
  select count(*) into n from public.casas where id = casa; assert n = 1, 'FALHA: convidado deveria ver a casa';
  select count(*) into n from public.casa_dados where casa_id = casa; assert n = 1, 'FALHA: convidado deveria ver os dados da casa';
  update public.casa_dados set conteudo = '{"contas":{}}', atualizado_por = auth.uid() where casa_id = casa;
  get diagnostics n = row_count; assert n = 1, 'FALHA: convidado deveria editar a casa';
  begin
    update public.casa_dados set atualizado_por = '00000000-0000-4000-8000-00000000000a' where casa_id = casa;
    raise exception 'FALHA: convidado gravou em nome de outra pessoa';
  exception when insufficient_privilege then null; end;
  begin
    update public.casa_membros set papel = 'dono' where user_id = auth.uid();
    raise exception 'FALHA: convidado mudou o próprio papel';
  exception when insufficient_privilege then null; end;
  update public.casa_membros set nome = 'Convidado 2' where user_id = auth.uid();
  get diagnostics n = row_count; assert n = 1, 'FALHA: convidado deveria mudar o próprio nome';
  update public.casa_membros set nome = 'hack' where user_id = '00000000-0000-4000-8000-00000000000a';
  get diagnostics n = row_count; assert n = 0, 'FALHA: convidado mudou o nome de outra pessoa';
  assert public.remover_membro(casa, '00000000-0000-4000-8000-00000000000a') = 'nao_pode', 'FALHA: convidado removeu o dono';
  select count(*) into n from storage.objects where bucket_id = 'casa'; assert n = 1, 'FALHA: convidado deveria ver o arquivo';
  insert into storage.objects (bucket_id, name) values ('casa', casa::text || '/2026-12/agua.jpg');
  raise notice 'OK convidado: vê e edita a casa, mas não vê dados pessoais nem vira dono';
end $$;

-- ================= ESTRANHO =================
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';

do $$
declare casa uuid := current_setting('teste.casa')::uuid; n int;
begin
  select count(*) into n from public.dados; assert n = 0, 'FALHA: estranho viu dados pessoais';
  select count(*) into n from public.casas; assert n = 0, 'FALHA: estranho viu a casa';
  select count(*) into n from public.casa_membros; assert n = 0, 'FALHA: estranho viu membros';
  select count(*) into n from public.casa_dados; assert n = 0, 'FALHA: estranho viu dados da casa';
  update public.casa_dados set conteudo = '{}' where casa_id = casa;
  get diagnostics n = row_count; assert n = 0, 'FALHA: estranho alterou a casa';
  select count(*) into n from storage.objects where bucket_id = 'casa'; assert n = 0, 'FALHA: estranho viu arquivos';
  begin
    insert into storage.objects (bucket_id, name) values ('casa', casa::text || '/2026-12/invasao.pdf');
    raise exception 'FALHA: estranho enviou arquivo para a casa';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('casa', 'qualquer-coisa/invasao.pdf');
    raise exception 'FALHA: estranho enviou arquivo fora de uma casa';
  exception when insufficient_privilege then null; end;
  begin
    perform public.adicionar_membro(casa, 'estranho.teste@exemplo.invalid', 'Eu');
    raise exception 'FALHA: estranho se convidou para a casa';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;
  assert public.remover_membro(casa, '00000000-0000-4000-8000-00000000000b') = 'nao_pode', 'FALHA: estranho removeu alguém';
  begin
    insert into public.casa_membros (casa_id, user_id, papel) values (casa, auth.uid(), 'dono');
    raise exception 'FALHA: estranho se colocou na casa';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.casas (nome) values ('casa direta');
    raise exception 'FALHA: estranho criou casa sem a função';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.dados (user_id, conteudo) values ('00000000-0000-4000-8000-00000000000b', '{}');
    raise exception 'FALHA: estranho criou linha de dados em nome de outra pessoa';
  exception when insufficient_privilege then null; end;
  insert into public.dados (conteudo) values ('{"teste":"estranho"}');
  select count(*) into n from public.dados; assert n = 1, 'FALHA: estranho deveria ver só a própria linha';
  raise notice 'OK estranho: não vê nem altera nada da casa nem de outras pessoas';
end $$;

-- ================= VISITANTE SEM LOGIN (anon) =================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

do $$
declare n int;
begin
  begin select count(*) into n from public.dados; raise exception 'FALHA: anon leu dados';
  exception when insufficient_privilege then null; end;
  begin select count(*) into n from public.casa_dados; raise exception 'FALHA: anon leu casa_dados';
  exception when insufficient_privilege then null; end;
  begin perform public.criar_casa('x', 'y'); raise exception 'FALHA: anon criou casa';
  exception when insufficient_privilege then null; end;
  begin perform public.adicionar_membro(gen_random_uuid(), 'a@b.c', 'x'); raise exception 'FALHA: anon chamou adicionar_membro';
  exception when insufficient_privilege then null; end;
  select count(*) into n from storage.objects where bucket_id = 'casa'; assert n = 0, 'FALHA: anon viu arquivos';
  raise notice 'OK anon: sem acesso';
end $$;

-- ================= DONO remove o convidado =================
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare casa uuid := current_setting('teste.casa')::uuid;
begin
  assert public.remover_membro(casa, '00000000-0000-4000-8000-00000000000a') = 'nao_pode', 'FALHA: dono removeu a si mesmo';
  assert public.remover_membro(casa, '00000000-0000-4000-8000-00000000000b') = 'ok', 'FALHA: dono não conseguiu remover';
end $$;
set local request.jwt.claims to '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.casa_dados; assert n = 0, 'FALHA: removido ainda vê a casa';
  select count(*) into n from storage.objects where bucket_id = 'casa'; assert n = 0, 'FALHA: removido ainda vê arquivos';
  raise notice 'OK remoção: quem saiu perde o acesso';
end $$;

select 'TODOS OS TESTES PASSARAM' as resultado;

-- apaga tudo o que o teste criou (usuárias, casa, arquivos, dados)
rollback;
