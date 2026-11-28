-- =====================================================================
-- Desfaz a migração 003. ATENÇÃO: remove as tabelas NOVAS (eventos de pedido,
-- histórico de margem, níveis/resgates, auditoria) e as colunas NOVAS.
-- Não toca em profiles.wallet_balance, user_orders existentes (exceto colunas novas),
-- wallet_transactions, coupon_redemptions ou cupons criados antes da 003.
-- Cupons pessoais (ranking) são mantidos, mas DESATIVADOS, para não virarem públicos.
-- Faça backup antes de rodar.
-- =====================================================================
drop function if exists public.wallet_purchase_v2(uuid, text, text, text, numeric, numeric, numeric, text, text, jsonb, text);
drop function if exists public.admin_coupon_stats();
drop function if exists public.admin_set_settings(numeric, numeric, numeric, boolean, boolean);
drop function if exists public.admin_get_settings();
drop function if exists public.admin_overview();
drop function if exists public.my_coupons();
drop function if exists public.check_coupon_for(text, numeric, text);
drop function if exists public.claim_reward(uuid);
drop function if exists public.my_ranking();
drop function if exists public.ranking_top10();
drop function if exists public.tier_for(numeric);
drop function if exists public.user_spent(uuid);

drop trigger if exists audit_coupons on public.coupons;
drop trigger if exists audit_reward_tiers on public.reward_tiers;
drop trigger if exists audit_store_settings on public.store_settings;
drop function if exists public.audit_row();

-- Cupons pessoais NÃO podem virar públicos ao perder o dono: desativa antes.
update public.coupons set active = false where owner_user_id is not null;
alter table public.coupons drop constraint if exists coupons_reward_tier_fk;
drop table if exists public.reward_claims;
drop table if exists public.reward_tiers;
drop table if exists public.admin_audit;
drop table if exists public.margin_history;
drop table if exists public.store_settings;
drop table if exists public.order_events;

alter table public.user_favorites drop column if exists order_id;
alter table public.user_orders
  drop column if exists listing_snapshot, drop column if exists paid_at, drop column if exists cost_price,
  drop column if exists margin_percent, drop column if exists wallet_used, drop column if exists terms_version,
  drop column if exists terms_accepted_at, drop column if exists supplier_status, drop column if exists last_error;
alter table public.profiles
  drop constraint if exists profiles_display_name_len, drop constraint if exists profiles_discord_len,
  drop column if exists discord, drop column if exists rank_public, drop column if exists show_avatar,
  drop column if exists show_name, drop column if exists show_spent, drop column if exists show_discord;
alter table public.coupons
  drop constraint if exists coupons_kind_chk, drop constraint if exists coupons_value_chk,
  drop column if exists name, drop column if exists description, drop column if exists kind,
  drop column if exists amount_off, drop column if exists min_purchase, drop column if exists starts_at,
  drop column if exists is_public, drop column if exists owner_user_id, drop column if exists source,
  drop column if exists reward_tier_id, drop column if exists archived, drop column if exists games;

drop policy if exists avatars_insert_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;
drop policy if exists avatars_delete_own on storage.objects;
-- O bucket "avatars" e as fotos enviadas são mantidos (apague pelo painel se quiser).
