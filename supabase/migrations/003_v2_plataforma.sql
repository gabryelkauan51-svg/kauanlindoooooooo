-- =====================================================================
-- Kauan Store V2: perfil/privacidade, snapshot do anúncio, eventos do pedido,
-- margem configurável, cupons públicos/pessoais, ranking e recompensas,
-- fotos de perfil, painel do dono e auditoria.
--
-- Rode DEPOIS de 001_kauan_store.sql e 002_coupons_wallet.sql.
-- Incremental e não destrutivo: só ADICIONA colunas, tabelas, funções e políticas.
-- Nenhum dado existente é apagado. Pode rodar mais de uma vez.
-- Para desfazer, veja 003_v2_plataforma_rollback.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfil: Discord e privacidade do ranking
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists discord text;
alter table public.profiles add column if not exists rank_public boolean not null default false;
alter table public.profiles add column if not exists show_avatar boolean not null default true;
alter table public.profiles add column if not exists show_name boolean not null default true;
alter table public.profiles add column if not exists show_spent boolean not null default false;
alter table public.profiles add column if not exists show_discord boolean not null default false;

-- Limites novos valem para gravações futuras (NOT VALID não reprocessa linhas antigas).
do $$ begin
  alter table public.profiles add constraint profiles_display_name_len
    check (display_name is null or char_length(display_name) between 1 and 50) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_discord_len
    check (discord is null or char_length(discord) <= 40) not valid;
exception when duplicate_object then null; end $$;

-- O cliente continua sem poder mexer em saldo; só nestas colunas do próprio perfil.
grant update (display_name, avatar_url, active_coupon, discord, rank_public, show_avatar, show_name, show_spent, show_discord)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- 2. Pedidos: snapshot do anúncio, datas, custo/margem, termos e falhas
-- ---------------------------------------------------------------------
alter table public.user_orders add column if not exists payment_method text not null default 'pix';
alter table public.user_orders add column if not exists listing_snapshot jsonb;
alter table public.user_orders add column if not exists paid_at timestamptz;
alter table public.user_orders add column if not exists cost_price numeric(12,2);
alter table public.user_orders add column if not exists margin_percent numeric(6,2);
alter table public.user_orders add column if not exists wallet_used numeric(12,2);
alter table public.user_orders add column if not exists terms_version text;
alter table public.user_orders add column if not exists terms_accepted_at timestamptz;
alter table public.user_orders add column if not exists supplier_status text;
alter table public.user_orders add column if not exists last_error text;
create index if not exists user_orders_account_idx on public.user_orders(game, account_id);
create index if not exists user_orders_status_idx on public.user_orders(status);

-- Linha do tempo / auditoria do pedido (escrita só pelas Edge Functions).
create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.user_orders(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  kind text not null,             -- created | paid | delivered | supplier_error | refunded | note
  message text,
  created_at timestamptz not null default now()
);
create index if not exists order_events_order_idx on public.order_events(order_id, created_at);

-- Favoritos: liga a conta comprada ao pedido ("Já comprado" / "Ver minha compra").
alter table public.user_favorites add column if not exists order_id uuid references public.user_orders(id) on delete set null;

-- ---------------------------------------------------------------------
-- 3. Configuração da loja (margem) e histórico
-- ---------------------------------------------------------------------
-- margin_percent NULL = continua valendo o secret LEGAS_MARGIN_PERCENT (nada muda até o dono salvar).
create table if not exists public.store_settings (
  id smallint primary key default 1 check (id = 1),
  margin_percent numeric(6,2) check (margin_percent is null or margin_percent between 0 and 500),
  steam_margin_percent numeric(6,2) check (steam_margin_percent is null or steam_margin_percent between 0 and 500),
  fee_percent numeric(5,2) not null default 0 check (fee_percent between 0 and 50),
  allow_below_cost boolean not null default false,
  rewards_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.store_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.margin_history (
  id uuid primary key default gen_random_uuid(),
  field text not null,
  old_value numeric(6,2),
  new_value numeric(6,2),
  changed_by uuid,
  changed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. Cupons: públicos e pessoais, valor fixo, compra mínima, jogos, arquivo
-- ---------------------------------------------------------------------
alter table public.coupons add column if not exists max_uses int;
alter table public.coupons add column if not exists uses int not null default 0;
alter table public.coupons add column if not exists expires_at timestamptz;
alter table public.coupons add column if not exists name text;
alter table public.coupons add column if not exists description text;
alter table public.coupons add column if not exists kind text not null default 'percent';
alter table public.coupons add column if not exists amount_off numeric(12,2);
alter table public.coupons add column if not exists min_purchase numeric(12,2);
alter table public.coupons add column if not exists starts_at timestamptz;
alter table public.coupons add column if not exists is_public boolean not null default true;
alter table public.coupons add column if not exists owner_user_id uuid references auth.users(id) on delete cascade;
alter table public.coupons add column if not exists source text not null default 'admin';
alter table public.coupons add column if not exists reward_tier_id uuid;
alter table public.coupons add column if not exists archived boolean not null default false;
alter table public.coupons add column if not exists games text[];

-- Cupom de valor fixo não usa "percent".
alter table public.coupons alter column percent drop not null;
do $$ begin
  alter table public.coupons add constraint coupons_kind_chk check (kind in ('percent', 'fixed')) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.coupons add constraint coupons_value_chk
    check ((kind = 'percent' and percent between 1 and 99) or (kind = 'fixed' and amount_off > 0)) not valid;
exception when duplicate_object then null; end $$;

grant update (code, percent, active, max_uses, expires_at, name, description, kind, amount_off, min_purchase,
              starts_at, is_public, owner_user_id, archived, games) on public.coupons to authenticated;
grant insert on public.coupons to authenticated; -- a política coupons_owner_all restringe ao dono

-- ---------------------------------------------------------------------
-- 5. Ranking e níveis de recompensa
-- ---------------------------------------------------------------------
create table if not exists public.reward_tiers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color text not null default '#B9BEC8',
  threshold numeric(12,2) not null check (threshold > 0),
  percent int not null check (percent between 1 and 99),
  coupon_valid_days int check (coupon_valid_days is null or coupon_valid_days > 0),
  coupon_min_purchase numeric(12,2) not null default 5,
  coupon_max_uses int not null default 1 check (coupon_max_uses > 0),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.reward_tiers (name, color, threshold, percent, coupon_valid_days, sort)
select * from (values
  ('Bronze',   '#B98150',   50.00,  2, 60, 1),
  ('Prata',    '#B9BEC8',  150.00,  3, 60, 2),
  ('Ouro',     '#EAB62F',  350.00,  5, 60, 3),
  ('Platina',  '#55D6C2',  700.00, 10, 60, 4),
  ('Diamante', '#52B9EF', 1500.00, 15, 60, 5),
  ('Lendário', '#FF713D', 3000.00, 20, 60, 6)
) as t(name, color, threshold, percent, coupon_valid_days, sort)
where not exists (select 1 from public.reward_tiers);

do $$ begin
  alter table public.coupons add constraint coupons_reward_tier_fk
    foreign key (reward_tier_id) references public.reward_tiers(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tier_id uuid not null references public.reward_tiers(id) on delete restrict,
  coupon_id uuid references public.coupons(id) on delete set null,
  code text not null,
  created_at timestamptz not null default now(),
  unique (user_id, tier_id)
);

-- ---------------------------------------------------------------------
-- 6. Auditoria de alterações administrativas
-- ---------------------------------------------------------------------
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  table_name text not null,
  action text not null,
  row_id text,
  old_data jsonb,
  new_data jsonb,
  actor uuid,
  created_at timestamptz not null default now()
);

create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Só registra alterações feitas pelo dono (uso de cupom e resgates automáticos não poluem a auditoria).
  if not public.is_store_owner() then return coalesce(new, old); end if;
  insert into public.admin_audit (table_name, action, row_id, old_data, new_data, actor)
  values (
    tg_table_name, tg_op,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', ''),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    auth.uid()
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists audit_coupons on public.coupons;
create trigger audit_coupons after insert or update or delete on public.coupons
  for each row execute function public.audit_row();
drop trigger if exists audit_reward_tiers on public.reward_tiers;
create trigger audit_reward_tiers after insert or update or delete on public.reward_tiers
  for each row execute function public.audit_row();
drop trigger if exists audit_store_settings on public.store_settings;
create trigger audit_store_settings after update on public.store_settings
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------
-- 7. RLS das tabelas novas
-- ---------------------------------------------------------------------
alter table public.order_events enable row level security;
alter table public.store_settings enable row level security;
alter table public.margin_history enable row level security;
alter table public.reward_tiers enable row level security;
alter table public.reward_claims enable row level security;
alter table public.admin_audit enable row level security;

drop policy if exists order_events_own on public.order_events;
create policy order_events_own on public.order_events for select to authenticated
  using (user_id = auth.uid() or public.is_store_owner());
revoke insert, update, delete on public.order_events from authenticated, anon;

drop policy if exists store_settings_owner_read on public.store_settings;
create policy store_settings_owner_read on public.store_settings for select to authenticated using (public.is_store_owner());
revoke insert, update, delete on public.store_settings from authenticated, anon;

drop policy if exists margin_history_owner on public.margin_history;
create policy margin_history_owner on public.margin_history for select to authenticated using (public.is_store_owner());
revoke insert, update, delete on public.margin_history from authenticated, anon;

drop policy if exists reward_tiers_read on public.reward_tiers;
drop policy if exists reward_tiers_owner on public.reward_tiers;
create policy reward_tiers_read on public.reward_tiers for select to anon, authenticated using (true);
create policy reward_tiers_owner on public.reward_tiers for all to authenticated
  using (public.is_store_owner()) with check (public.is_store_owner());

drop policy if exists reward_claims_own on public.reward_claims;
create policy reward_claims_own on public.reward_claims for select to authenticated
  using (user_id = auth.uid() or public.is_store_owner());
revoke insert, update, delete on public.reward_claims from authenticated, anon;

drop policy if exists admin_audit_owner on public.admin_audit;
create policy admin_audit_owner on public.admin_audit for select to authenticated using (public.is_store_owner());
revoke insert, update, delete on public.admin_audit from authenticated, anon;

-- ---------------------------------------------------------------------
-- 8. Funções: gasto, ranking, recompensas
-- ---------------------------------------------------------------------
-- Total gasto = soma do valor PAGO (já líquido de descontos) dos pedidos pagos/entregues.
-- Pendentes, expirados, cancelados e estornados (status 'failed') não entram. Depósitos não entram.
create or replace function public.user_spent(p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(final_price), 0)::numeric(12,2)
    from public.user_orders
   where user_id = p_user and status in ('paid', 'delivered') and final_price is not null;
$$;
revoke execute on function public.user_spent(uuid) from public, anon, authenticated;

create or replace function public.tier_for(p_spent numeric)
returns public.reward_tiers language sql stable security definer set search_path = public as $$
  select * from public.reward_tiers where active and threshold <= p_spent order by threshold desc limit 1;
$$;
revoke execute on function public.tier_for(numeric) from public, anon, authenticated;

-- Top 10 público: só quem autorizou participar. Nome/foto/valor só se autorizados.
create or replace function public.ranking_top10()
returns table(pos int, display_name text, avatar_url text, discord text, tier_name text, tier_color text, spent numeric)
language sql stable security definer set search_path = public as $$
  with totals as (
    select o.user_id, sum(o.final_price)::numeric(12,2) as total
      from public.user_orders o
     where o.status in ('paid', 'delivered') and o.final_price is not null
     group by o.user_id
  ), ranked as (
    select p.*, t.total, row_number() over (order by t.total desc, p.created_at asc) as rn
      from totals t join public.profiles p on p.id = t.user_id
     where p.rank_public and t.total > 0
  )
  select r.rn::int,
         case when r.show_name and coalesce(trim(r.display_name), '') <> '' then r.display_name else 'Comprador anônimo' end,
         case when r.show_avatar then r.avatar_url else null end,
         case when r.show_discord then r.discord else null end,
         (select name from public.reward_tiers rt where rt.active and rt.threshold <= r.total order by rt.threshold desc limit 1),
         (select color from public.reward_tiers rt where rt.active and rt.threshold <= r.total order by rt.threshold desc limit 1),
         case when r.show_spent then r.total else null end
    from ranked r
   where r.rn <= 10
   order by r.rn;
$$;
grant execute on function public.ranking_top10() to anon, authenticated;

-- Progresso do próprio cliente (posição entre todos os compradores, mesmo fora do Top 10).
create or replace function public.my_ranking()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_spent numeric(12,2);
  v_pos int;
  v_public boolean;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  v_spent := public.user_spent(v_user);
  select count(*) + 1 into v_pos from (
    select user_id, sum(final_price) s from public.user_orders
     where status in ('paid', 'delivered') and final_price is not null group by user_id
  ) x where x.s > v_spent;
  select rank_public into v_public from public.profiles where id = v_user;
  return jsonb_build_object(
    'spent', v_spent,
    'position', case when v_spent > 0 then v_pos else null end,
    'participating', coalesce(v_public, false),
    'enabled', (select rewards_enabled from public.store_settings where id = 1),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('tier_id', c.tier_id, 'code', c.code, 'created_at', c.created_at))
                          from public.reward_claims c where c.user_id = v_user), '[]'::jsonb)
  );
end;
$$;
grant execute on function public.my_ranking() to authenticated;

-- Resgate: gera cupom pessoal único, uma vez por nível (a constraint unique impede duplicatas).
create or replace function public.claim_reward(p_tier uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_tier public.reward_tiers%rowtype;
  v_spent numeric(12,2);
  v_code text;
  v_coupon uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce((select rewards_enabled from public.store_settings where id = 1), true) then raise exception 'REWARDS_DISABLED'; end if;
  select * into v_tier from public.reward_tiers where id = p_tier and active;
  if not found then raise exception 'TIER_NOT_FOUND'; end if;
  -- Trava por cliente: dois cliques simultâneos não geram dois cupons.
  perform pg_advisory_xact_lock(hashtext('claim:' || v_user::text));
  if exists (select 1 from public.reward_claims where user_id = v_user and tier_id = p_tier) then raise exception 'ALREADY_CLAIMED'; end if;
  v_spent := public.user_spent(v_user);
  if v_spent < v_tier.threshold then raise exception 'NOT_ELIGIBLE'; end if;

  v_code := 'KS-' || upper(left(regexp_replace(translate(v_tier.name, 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeioooucAAAAEEIOOOUC'), '[^A-Za-z]', '', 'g'), 8))
            || '-' || upper(substr(md5(random()::text || clock_timestamp()::text || v_user::text), 1, 6));
  insert into public.coupons (code, percent, kind, active, is_public, owner_user_id, source, reward_tier_id,
                              max_uses, min_purchase, expires_at, name)
  values (v_code, v_tier.percent, 'percent', true, false, v_user, 'reward', v_tier.id,
          v_tier.coupon_max_uses, v_tier.coupon_min_purchase,
          case when v_tier.coupon_valid_days is null then null else now() + make_interval(days => v_tier.coupon_valid_days) end,
          'Recompensa do nível ' || v_tier.name)
  returning id into v_coupon;
  insert into public.reward_claims (user_id, tier_id, coupon_id, code) values (v_user, v_tier.id, v_coupon, v_code);
  return jsonb_build_object('ok', true, 'code', v_code, 'percent', v_tier.percent);
end;
$$;
grant execute on function public.claim_reward(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Cupons: validação completa e lista do cliente
-- ---------------------------------------------------------------------
-- Devolve { ok, code, kind, percent, amount_off, discount, reason }.
-- reason: not_found | inactive | archived | not_started | expired | exhausted | already_used | min_purchase | not_eligible
create or replace function public.check_coupon_for(p_code text, p_amount numeric default null, p_game text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c public.coupons%rowtype;
  v_discount numeric(12,2);
begin
  select * into c from public.coupons where upper(code) = upper(trim(coalesce(p_code, ''))) limit 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  -- Cupom pessoal de outro cliente: responde como inexistente (não revela que existe).
  if c.owner_user_id is not null and c.owner_user_id is distinct from auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if c.archived then return jsonb_build_object('ok', false, 'reason', 'archived', 'code', c.code); end if;
  if not c.active then return jsonb_build_object('ok', false, 'reason', 'inactive', 'code', c.code); end if;
  if c.starts_at is not null and c.starts_at > now() then return jsonb_build_object('ok', false, 'reason', 'not_started', 'code', c.code); end if;
  if c.expires_at is not null and c.expires_at <= now() then return jsonb_build_object('ok', false, 'reason', 'expired', 'code', c.code); end if;
  if c.max_uses is not null and c.uses >= c.max_uses then return jsonb_build_object('ok', false, 'reason', 'exhausted', 'code', c.code); end if;
  if auth.uid() is not null and exists (select 1 from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = auth.uid()) then
    return jsonb_build_object('ok', false, 'reason', 'already_used', 'code', c.code);
  end if;
  if p_game is not null and c.games is not null and array_length(c.games, 1) > 0 and not (p_game = any (c.games)) then
    return jsonb_build_object('ok', false, 'reason', 'not_eligible', 'code', c.code);
  end if;
  if p_amount is not null and c.min_purchase is not null and p_amount < c.min_purchase then
    return jsonb_build_object('ok', false, 'reason', 'min_purchase', 'code', c.code, 'min_purchase', c.min_purchase);
  end if;
  v_discount := case
    when p_amount is null then null
    when c.kind = 'fixed' then least(c.amount_off, p_amount)
    else round(p_amount * c.percent / 100.0, 2) end;
  return jsonb_build_object('ok', true, 'code', c.code, 'kind', c.kind, 'percent', c.percent,
                            'amount_off', c.amount_off, 'discount', v_discount, 'min_purchase', c.min_purchase,
                            'expires_at', c.expires_at);
end;
$$;
grant execute on function public.check_coupon_for(text, numeric, text) to authenticated;

-- Cupons visíveis ao cliente: públicos ativos + os pessoais dele (inclusive usados/expirados, para histórico).
create or replace function public.my_coupons()
returns table(id uuid, code text, name text, description text, kind text, percent int, amount_off numeric,
              min_purchase numeric, max_uses int, uses int, expires_at timestamptz, starts_at timestamptz,
              games text[], source text, tier_name text, tier_color text, personal boolean, used_by_me boolean, status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.code, c.name, c.description, c.kind, c.percent, c.amount_off, c.min_purchase, c.max_uses, c.uses,
         c.expires_at, c.starts_at, c.games, c.source, t.name, t.color,
         c.owner_user_id is not null,
         exists (select 1 from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = auth.uid()),
         case
           when exists (select 1 from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = auth.uid()) then 'used'
           when c.expires_at is not null and c.expires_at <= now() then 'expired'
           when c.max_uses is not null and c.uses >= c.max_uses then 'exhausted'
           when c.starts_at is not null and c.starts_at > now() then 'scheduled'
           else 'available' end
    from public.coupons c
    left join public.reward_tiers t on t.id = c.reward_tier_id
   where not c.archived
     and (
       (c.owner_user_id = auth.uid())
       or (c.owner_user_id is null and c.is_public and c.active
           and (c.expires_at is null or c.expires_at > now())
           and (c.max_uses is null or c.uses < c.max_uses))
     )
   order by (c.owner_user_id is not null) desc, c.created_at desc;
$$;
grant execute on function public.my_coupons() to authenticated;

-- ---------------------------------------------------------------------
-- 10. Compra com saldo V2 (chamada só pela Edge Function wallet-checkout)
--     Mesma regra da wallet_purchase original + cupom pessoal/valor fixo/compra mínima/jogos,
--     trava da conta (não vende a mesma conta duas vezes) e proteção contra venda abaixo do custo.
--     A função original wallet_purchase continua existindo, sem alterações.
-- ---------------------------------------------------------------------
create or replace function public.wallet_purchase_v2(
  p_user uuid, p_game text, p_account_id text, p_title text, p_price numeric, p_cost numeric,
  p_margin numeric, p_coupon text, p_external_ref text, p_snapshot jsonb, p_terms_version text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_balance numeric(12,2);
  v_coupon public.coupons%rowtype;
  v_discount numeric(12,2) := 0;
  v_final numeric(12,2);
  v_order uuid;
  v_code text := nullif(upper(trim(coalesce(p_coupon, ''))), '');
  v_settings public.store_settings%rowtype;
begin
  if p_price is null or p_price <= 0 then raise exception 'PRICE_UNAVAILABLE'; end if;
  select * into v_settings from public.store_settings where id = 1;

  -- Uma conta só pode ser vendida uma vez: trava pela conta e confere pedidos pagos.
  perform pg_advisory_xact_lock(hashtext('acc:' || coalesce(p_game, '') || ':' || coalesce(p_account_id, '')));
  if exists (select 1 from public.user_orders where game = p_game and account_id = p_account_id and status in ('paid', 'delivered')) then
    raise exception 'ACCOUNT_ALREADY_SOLD';
  end if;

  select wallet_balance into v_balance from public.profiles where id = p_user for update;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;

  if v_code is not null then
    select * into v_coupon from public.coupons where upper(code) = v_code for update;
    if not found then raise exception 'COUPON_NOT_FOUND'; end if;
    if v_coupon.owner_user_id is not null and v_coupon.owner_user_id <> p_user then raise exception 'COUPON_NOT_FOUND'; end if;
    if v_coupon.archived or not v_coupon.active then raise exception 'COUPON_INACTIVE'; end if;
    if v_coupon.starts_at is not null and v_coupon.starts_at > now() then raise exception 'COUPON_NOT_STARTED'; end if;
    if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then raise exception 'COUPON_EXPIRED'; end if;
    if v_coupon.max_uses is not null and v_coupon.uses >= v_coupon.max_uses then raise exception 'COUPON_EXHAUSTED'; end if;
    if exists (select 1 from public.coupon_redemptions where coupon_id = v_coupon.id and user_id = p_user) then raise exception 'COUPON_ALREADY_USED'; end if;
    if v_coupon.games is not null and array_length(v_coupon.games, 1) > 0 and not (p_game = any (v_coupon.games)) then raise exception 'COUPON_NOT_ELIGIBLE'; end if;
    if v_coupon.min_purchase is not null and p_price < v_coupon.min_purchase then raise exception 'COUPON_MIN_PURCHASE'; end if;
    v_discount := case when v_coupon.kind = 'fixed' then least(v_coupon.amount_off, p_price)
                       else round(p_price * v_coupon.percent / 100.0, 2) end;
  end if;

  v_final := greatest(round(p_price - v_discount, 2), 0);
  if v_final <= 0 then raise exception 'INVALID_TOTAL'; end if;

  -- Proteção contra prejuízo: não vende abaixo do custo + taxas, salvo autorização do dono.
  if p_cost is not null and not coalesce(v_settings.allow_below_cost, false)
     and v_final < round(p_cost * (1 + coalesce(v_settings.fee_percent, 0) / 100.0), 2) then
    raise exception 'BELOW_COST';
  end if;

  if v_balance < v_final then raise exception 'INSUFFICIENT_BALANCE'; end if;

  update public.profiles
     set wallet_balance = wallet_balance - v_final,
         active_coupon = case when v_code is not null and upper(coalesce(active_coupon, '')) = v_code then null else active_coupon end
   where id = p_user;

  insert into public.user_orders (user_id, external_ref, game, account_id, title, status, final_price, original_price,
                                  coupon_code, payment_method, listing_snapshot, paid_at, cost_price, margin_percent,
                                  wallet_used, terms_version, terms_accepted_at, supplier_status)
  values (p_user, p_external_ref, p_game, p_account_id, p_title, 'paid', v_final,
          case when v_discount > 0 then p_price else null end,
          case when v_code is not null then v_coupon.code else null end, 'wallet', p_snapshot, now(),
          p_cost, p_margin, v_final, p_terms_version, now(), 'awaiting_supplier')
  returning id into v_order;

  insert into public.wallet_transactions (user_id, amount, kind, description)
  values (p_user, -v_final, 'purchase',
          left(coalesce(p_title, 'Compra') || case when v_code is not null then ' (cupom ' || v_coupon.code || ')' else '' end, 200));

  if v_code is not null then
    insert into public.coupon_redemptions (coupon_id, user_id, order_id, code, percent, discount)
    values (v_coupon.id, p_user, v_order, v_coupon.code, coalesce(v_coupon.percent, 0), v_discount);
    update public.coupons set uses = uses + 1 where id = v_coupon.id;
  end if;

  insert into public.order_events (order_id, user_id, kind, message) values (v_order, p_user, 'paid', 'Pago com saldo da carteira');

  return jsonb_build_object(
    'orderId', v_order, 'externalRef', p_external_ref, 'originalPrice', p_price, 'discount', v_discount,
    'finalPrice', v_final, 'couponCode', case when v_code is not null then v_coupon.code else null end,
    'percent', coalesce(v_coupon.percent, 0), 'balance', v_balance - v_final
  );
end;
$$;
revoke execute on function public.wallet_purchase_v2(uuid, text, text, text, numeric, numeric, numeric, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.wallet_purchase_v2(uuid, text, text, text, numeric, numeric, numeric, text, text, jsonb, text) to service_role;

-- ---------------------------------------------------------------------
-- 11. Painel do dono
-- ---------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if not public.is_store_owner() then raise exception 'NOT_OWNER'; end if;
  select jsonb_build_object(
    'orders_total',     count(*),
    'orders_pending',   count(*) filter (where status = 'pending'),
    'orders_paid',      count(*) filter (where status = 'paid'),
    'orders_delivered', count(*) filter (where status = 'delivered'),
    'orders_failed',    count(*) filter (where status = 'failed'),
    'supplier_errors',  count(*) filter (where last_error is not null),
    'wallet_awaiting_supplier', count(*) filter (where payment_method = 'wallet' and status = 'paid'),
    'revenue',          coalesce(sum(final_price) filter (where status in ('paid', 'delivered')), 0),
    'cost_known',       coalesce(sum(cost_price) filter (where status in ('paid', 'delivered') and cost_price is not null), 0),
    'revenue_with_cost', coalesce(sum(final_price) filter (where status in ('paid', 'delivered') and cost_price is not null), 0),
    'orders_with_cost', count(*) filter (where status in ('paid', 'delivered') and cost_price is not null),
    'discounts',        coalesce(sum(original_price - final_price) filter (where status in ('paid', 'delivered') and original_price > final_price), 0),
    'fee_percent',      (select fee_percent from public.store_settings where id = 1)
  ) into r from public.user_orders;
  return r;
end;
$$;
grant execute on function public.admin_overview() to authenticated;

create or replace function public.admin_get_settings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_store_owner() then raise exception 'NOT_OWNER'; end if;
  return (select to_jsonb(s) from public.store_settings s where id = 1);
end;
$$;
grant execute on function public.admin_get_settings() to authenticated;

-- Altera margem/taxa/permissões. Registra histórico. Não mexe em pedidos existentes.
create or replace function public.admin_set_settings(
  p_margin numeric, p_steam_margin numeric, p_fee numeric, p_allow_below_cost boolean, p_rewards_enabled boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.store_settings%rowtype;
begin
  if not public.is_store_owner() then raise exception 'NOT_OWNER'; end if;
  if p_margin is not null and (p_margin < 0 or p_margin > 500) then raise exception 'INVALID_MARGIN'; end if;
  if p_steam_margin is not null and (p_steam_margin < 0 or p_steam_margin > 500) then raise exception 'INVALID_MARGIN'; end if;
  if p_fee is not null and (p_fee < 0 or p_fee > 50) then raise exception 'INVALID_FEE'; end if;
  select * into s from public.store_settings where id = 1 for update;
  if p_margin is distinct from s.margin_percent then
    insert into public.margin_history (field, old_value, new_value, changed_by) values ('margin_percent', s.margin_percent, p_margin, auth.uid());
  end if;
  if p_steam_margin is distinct from s.steam_margin_percent then
    insert into public.margin_history (field, old_value, new_value, changed_by) values ('steam_margin_percent', s.steam_margin_percent, p_steam_margin, auth.uid());
  end if;
  update public.store_settings
     set margin_percent = p_margin, steam_margin_percent = p_steam_margin,
         fee_percent = coalesce(p_fee, fee_percent),
         allow_below_cost = coalesce(p_allow_below_cost, allow_below_cost),
         rewards_enabled = coalesce(p_rewards_enabled, rewards_enabled),
         updated_at = now(), updated_by = auth.uid()
   where id = 1;
  return (select to_jsonb(x) from public.store_settings x where id = 1);
end;
$$;
grant execute on function public.admin_set_settings(numeric, numeric, numeric, boolean, boolean) to authenticated;

-- Estatísticas por cupom para o dono.
create or replace function public.admin_coupon_stats()
returns table(coupon_id uuid, redemptions bigint, total_discount numeric, sales numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_store_owner() then raise exception 'NOT_OWNER'; end if;
  return query
    select r.coupon_id, count(*), coalesce(sum(r.discount), 0)::numeric,
           coalesce(sum(o.final_price) filter (where o.status in ('paid', 'delivered')), 0)::numeric
      from public.coupon_redemptions r left join public.user_orders o on o.id = r.order_id
     group by r.coupon_id;
end;
$$;
grant execute on function public.admin_coupon_stats() to authenticated;

-- ---------------------------------------------------------------------
-- 12. Fotos de perfil (Supabase Storage)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

drop policy if exists avatars_insert_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- 13. Tempo real para eventos e favoritos
-- ---------------------------------------------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.order_events; exception when others then null; end;
end $$;
