-- Testes da migração 003 (rodados em Postgres local com stubs de auth/storage).
-- Cada bloco lança exceção se a regra não for respeitada.
\set ON_ERROR_STOP 1
begin;

-- Dados de teste (apenas nesta transação; nada é persistido: ROLLBACK no final)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'cliente.a@teste.local'),
  ('00000000-0000-0000-0000-00000000000b', 'cliente.b@teste.local'),
  ('00000000-0000-0000-0000-0000000000ff', 'dono@teste.local');
update public.profiles set wallet_balance = 300, rank_public = true, show_spent = true where id = '00000000-0000-0000-0000-00000000000a';
update public.profiles set rank_public = false where id = '00000000-0000-0000-0000-00000000000b';
insert into public.store_owners (email) values ('dono@teste.local');

insert into public.user_orders (user_id, external_ref, game, account_id, title, status, final_price) values
  ('00000000-0000-0000-0000-00000000000a', 't1', 'valorant', 'v1', 'Conta 1', 'delivered', 120.00),
  ('00000000-0000-0000-0000-00000000000a', 't2', 'fortnite', 'f1', 'Conta 2', 'paid', 40.00),
  ('00000000-0000-0000-0000-00000000000a', 't3', 'roblox',   'r1', 'Conta 3', 'pending', 999.00),
  ('00000000-0000-0000-0000-00000000000a', 't4', 'roblox',   'r2', 'Conta 4', 'failed', 500.00),
  ('00000000-0000-0000-0000-00000000000b', 't5', 'valorant', 'v2', 'Conta 5', 'delivered', 800.00);

-- ---------- Ranking ----------
do $$ declare n int; s numeric; begin
  select count(*) into n from public.ranking_top10();
  if n <> 1 then raise exception 'ranking deveria mostrar só quem autorizou (1), veio %', n; end if;
  select spent into s from public.ranking_top10() limit 1;
  if s <> 160.00 then raise exception 'gasto deveria ser 160 (só pagos/entregues), veio %', s; end if;
end $$;

-- Cliente A logado
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select set_config('request.jwt.claim.email', 'cliente.a@teste.local', true);
set local role authenticated;

do $$ declare r jsonb; begin
  r := public.my_ranking();
  if (r->>'spent')::numeric <> 160 then raise exception 'my_ranking spent errado: %', r; end if;
  if (r->>'position')::int <> 2 then raise exception 'posição deveria ser 2 (B gastou 800), veio %', r->>'position'; end if;
end $$;

-- Resgate: Bronze (50) e Prata (150) liberados, Ouro (350) não; sem duplicidade
do $$ declare bronze uuid; prata uuid; ouro uuid; r jsonb; ok boolean := false; begin
  select id into bronze from public.reward_tiers where name = 'Bronze';
  select id into prata  from public.reward_tiers where name = 'Prata';
  select id into ouro   from public.reward_tiers where name = 'Ouro';
  r := public.claim_reward(bronze);
  if not (r->>'ok')::boolean or (r->>'code') not like 'KS-BRONZE-%' then raise exception 'resgate bronze falhou: %', r; end if;
  perform public.claim_reward(prata);
  begin perform public.claim_reward(bronze); exception when others then ok := sqlerrm = 'ALREADY_CLAIMED'; end;
  if not ok then raise exception 'resgate duplicado deveria falhar'; end if;
  ok := false;
  begin perform public.claim_reward(ouro); exception when others then ok := sqlerrm = 'NOT_ELIGIBLE'; end;
  if not ok then raise exception 'ouro deveria ser NOT_ELIGIBLE'; end if;
end $$;

-- Cupons visíveis: os 2 pessoais do A + público LANCAMENTO20
do $$ declare n int; begin
  select count(*) into n from public.my_coupons() where personal;
  if n <> 2 then raise exception 'A deveria ver 2 cupons pessoais, viu %', n; end if;
  select count(*) into n from public.my_coupons() where code = 'LANCAMENTO20';
  if n <> 1 then raise exception 'cupom público deveria aparecer'; end if;
end $$;

-- Cliente não altera saldo nem configurações
do $$ declare ok boolean := false; begin
  begin update public.profiles set wallet_balance = 99999 where id = auth.uid(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'cliente conseguiu alterar o saldo!'; end if;
  ok := false;
  begin perform public.admin_overview(); exception when others then ok := sqlerrm = 'NOT_OWNER'; end;
  if not ok then raise exception 'admin_overview deveria recusar cliente'; end if;
  ok := false;
  begin perform public.admin_set_settings(70, 70, 0, false, true); exception when others then ok := sqlerrm = 'NOT_OWNER'; end;
  if not ok then raise exception 'cliente conseguiu alterar a margem!'; end if;
end $$;
update public.profiles set discord = 'cliente_a', show_name = false where id = auth.uid();

reset role;

-- Cliente B não enxerga nem usa o cupom pessoal de A
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
select set_config('request.jwt.claim.email', 'cliente.b@teste.local', true);
set local role authenticated;
do $$ declare code_a text; r jsonb; n int; begin
  select code into code_a from public.coupons where owner_user_id = '00000000-0000-0000-0000-00000000000a' limit 1;
  if code_a is not null then raise exception 'B não deveria ler cupons pessoais de A pela tabela'; end if;
  select count(*) into n from public.my_coupons() where personal;
  if n <> 0 then raise exception 'B não deveria ver cupons pessoais de A'; end if;
end $$;
reset role;
do $$ declare code_a text; r jsonb; begin
  select code into code_a from public.coupons where owner_user_id = '00000000-0000-0000-0000-00000000000a' limit 1;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
  r := public.check_coupon_for(code_a, 100, 'valorant');
  if (r->>'ok')::boolean or r->>'reason' <> 'not_found' then raise exception 'cupom pessoal de A deveria ser not_found para B: %', r; end if;
end $$;

-- ---------- Compra com saldo V2 (service role) ----------
do $$ declare r jsonb; ok boolean := false; bal numeric; code_a text; begin
  select code into code_a from public.coupons where owner_user_id = '00000000-0000-0000-0000-00000000000a' and percent = 3;
  -- 100,00 com cupom 3% => 97,00; custo 50 (ok)
  r := public.wallet_purchase_v2('00000000-0000-0000-0000-00000000000a', 'valorant', 'v99', 'Conta X', 100, 50, 70, code_a, 'w1', '{"title":"Conta X"}', '2026-11-28');
  if (r->>'finalPrice')::numeric <> 97.00 then raise exception 'total com cupom errado: %', r; end if;
  select wallet_balance into bal from public.profiles where id = '00000000-0000-0000-0000-00000000000a';
  if bal <> 203.00 then raise exception 'saldo deveria ser 203, ficou %', bal; end if;
  -- Mesma conta de novo => ACCOUNT_ALREADY_SOLD
  begin perform public.wallet_purchase_v2('00000000-0000-0000-0000-00000000000b', 'valorant', 'v99', 'Conta X', 100, 50, 70, null, 'w2', null, 'x');
  exception when others then ok := sqlerrm = 'ACCOUNT_ALREADY_SOLD'; end;
  if not ok then raise exception 'conta vendida duas vezes!'; end if;
  -- Cupom já usado => COUPON_ALREADY_USED
  ok := false;
  begin perform public.wallet_purchase_v2('00000000-0000-0000-0000-00000000000a', 'valorant', 'v100', 'Conta Y', 100, 50, 70, code_a, 'w3', null, 'x');
  exception when others then ok := sqlerrm in ('COUPON_ALREADY_USED', 'COUPON_EXHAUSTED'); end;
  if not ok then raise exception 'cupom usado duas vezes!'; end if;
  -- Abaixo do custo => BELOW_COST
  ok := false;
  begin perform public.wallet_purchase_v2('00000000-0000-0000-0000-00000000000a', 'valorant', 'v101', 'Conta Z', 60, 80, 70, null, 'w4', null, 'x');
  exception when others then ok := sqlerrm = 'BELOW_COST'; end;
  if not ok then raise exception 'venda abaixo do custo permitida!'; end if;
  -- Saldo insuficiente
  ok := false;
  begin perform public.wallet_purchase_v2('00000000-0000-0000-0000-00000000000a', 'valorant', 'v102', 'Conta W', 1000, 10, 70, null, 'w5', null, 'x');
  exception when others then ok := sqlerrm = 'INSUFFICIENT_BALANCE'; end;
  if not ok then raise exception 'saldo insuficiente não barrou'; end if;
end $$;

-- ---------- Dono ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ff', true);
select set_config('request.jwt.claim.email', 'dono@teste.local', true);
set local role authenticated;
do $$ declare r jsonb; n int; begin
  r := public.admin_overview();
  if (r->>'orders_total')::int < 5 then raise exception 'overview errado: %', r; end if;
  r := public.admin_set_settings(70, 70, 1.5, false, true);
  if (r->>'margin_percent')::numeric <> 70 then raise exception 'margem não salva: %', r; end if;
  select count(*) into n from public.margin_history;
  if n <> 2 then raise exception 'histórico de margem deveria ter 2 linhas, tem %', n; end if;
  begin perform public.admin_set_settings(900, null, 0, false, true); raise exception 'margem 900 aceita!';
  exception when others then if sqlerrm <> 'INVALID_MARGIN' then raise; end if; end;
  select count(*) into n from public.admin_audit where table_name = 'store_settings';
  if n < 1 then raise exception 'auditoria não registrou'; end if;
end $$;
reset role;

-- Ranking respeita privacidade (A desligou o nome)
do $$ declare nm text; begin
  select display_name into nm from public.ranking_top10() limit 1;
  if nm <> 'Comprador anônimo' then raise exception 'nome deveria estar oculto, veio %', nm; end if;
end $$;

select 'TODOS OS TESTES PASSARAM' as resultado;
rollback;
