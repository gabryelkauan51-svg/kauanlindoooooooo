import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type {
  DbCoupon, DbFavorite, DbOrder, DbProfile, FavoriteSnapshot, GameSlug, OrderEvent, WalletTx,
} from '../types';

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

/* ------------------------------ Perfil ------------------------------ */

const PROFILE_COLS = 'id, email, display_name, avatar_url, provider, wallet_balance, active_coupon';
/** Colunas da migração 003: lidas à parte para o site não quebrar se ela ainda não rodou. */
const PRIVACY_COLS = 'discord, rank_public, show_avatar, show_name, show_spent, show_discord';

/** Carrega o perfil; se for o primeiro login e ainda não existir, cria (só colunas permitidas). */
export async function ensureProfile(user: User): Promise<DbProfile> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLS).eq('id', user.id).maybeSingle();
  fail(error);
  if (data) return normalizeProfile(data);

  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
  const insert = {
    id: user.id,
    email: user.email ?? null,
    display_name: meta.full_name || meta.name || user.email?.split('@')[0] || 'Cliente',
    avatar_url: meta.avatar_url || meta.picture || null,
    provider: (user.app_metadata?.provider as string | undefined) ?? 'email',
  };
  const created = await supabase.from('profiles').upsert(insert, { onConflict: 'id', ignoreDuplicates: true });
  fail(created.error);
  const again = await supabase.from('profiles').select(PROFILE_COLS).eq('id', user.id).maybeSingle();
  fail(again.error);
  return normalizeProfile(again.data ?? { ...insert, wallet_balance: 0, active_coupon: null });
}

function normalizeProfile(r: any): DbProfile {
  return { ...r, wallet_balance: Number(r.wallet_balance ?? 0) };
}

export interface ProfilePrivacy {
  discord: string | null;
  rank_public: boolean;
  show_avatar: boolean;
  show_name: boolean;
  show_spent: boolean;
  show_discord: boolean;
}

export async function getPrivacy(id: string): Promise<ProfilePrivacy | null> {
  const { data, error } = await supabase.from('profiles').select(PRIVACY_COLS).eq('id', id).maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  return {
    discord: (r.discord as string | null) ?? null,
    rank_public: r.rank_public === true,
    show_avatar: r.show_avatar !== false,
    show_name: r.show_name !== false,
    show_spent: r.show_spent !== false,
    show_discord: r.show_discord === true,
  };
}

const AVATAR_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

/** Confere a assinatura real do arquivo (não confia só na extensão). */
export async function sniffImage(file: File): Promise<string | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('89504e470d0a1a0a')) return 'image/png';
  if (hex.startsWith('47494638')) return 'image/gif';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp';
  return null;
}

/** Envia a foto para avatars/<uid>/ e devolve a URL pública. */
export async function uploadAvatar(userId: string, file: File): Promise<string> {
  if (file.size > AVATAR_MAX_BYTES) throw new Error('A imagem passa de 5 MB.');
  const type = await sniffImage(file);
  if (!type || !AVATAR_TYPES[type]) throw new Error('Use uma imagem JPG, PNG, GIF ou WebP.');
  const path = `${userId}/avatar-${Date.now()}.${AVATAR_TYPES[type]}`;
  const up = await supabase.storage.from('avatars').upload(path, file, { contentType: type, upsert: false, cacheControl: '3600' });
  if (up.error) throw new Error('Não foi possível enviar a foto. Tente de novo.');
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}

export async function updateProfile(id: string, patch: {
  display_name?: string; active_coupon?: string | null; avatar_url?: string | null; discord?: string | null;
  rank_public?: boolean; show_avatar?: boolean; show_name?: boolean; show_spent?: boolean; show_discord?: boolean;
}) {
  const { error } = await supabase.from('profiles').update(patch).eq('id', id);
  fail(error);
}

/* ------------------------------ Pedidos (somente leitura no navegador) ------------------------------ */

const ORDER_COLS = 'id, external_ref, order_id, game, account_id, title, status, final_price, original_price, coupon_code, checkout, delivery, delivered_at, created_at';
/** Colunas da 003 que o cliente pode ver (custo, margem e erros do fornecedor ficam de fora). */
const ORDER_COLS_V2 = `${ORDER_COLS}, payment_method, listing_snapshot, paid_at, wallet_used, supplier_status`;

export async function listOrders(): Promise<DbOrder[]> {
  let res: { data: any[] | null; error: any } = await supabase.from('user_orders').select(ORDER_COLS_V2).order('created_at', { ascending: false });
  if (res.error) res = await supabase.from('user_orders').select(ORDER_COLS).order('created_at', { ascending: false });
  fail(res.error);
  return ((res.data ?? []) as any[]).map((o) => ({
    ...o,
    final_price: o.final_price === null || o.final_price === undefined ? null : Number(o.final_price),
    original_price: o.original_price === null || o.original_price === undefined ? null : Number(o.original_price),
    wallet_used: o.wallet_used === null || o.wallet_used === undefined ? null : Number(o.wallet_used),
  }));
}

export async function listOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const { data, error } = await supabase.from('order_events').select('id, order_id, kind, message, created_at').eq('order_id', orderId).order('created_at');
  if (error) return [];
  return (data ?? []) as OrderEvent[];
}

/* ------------------------------ Favoritos ------------------------------ */

export async function listFavorites(): Promise<DbFavorite[]> {
  const v2 = await supabase.from('user_favorites').select('id, game, item_id, snapshot, created_at, order_id').order('created_at', { ascending: false });
  if (!v2.error) return (v2.data ?? []) as DbFavorite[];
  const { data, error } = await supabase
    .from('user_favorites')
    .select('id, game, item_id, snapshot, created_at')
    .order('created_at', { ascending: false });
  fail(error);
  return (data ?? []) as DbFavorite[];
}

export async function addFavorite(userId: string, game: GameSlug, itemId: string, snapshot: FavoriteSnapshot) {
  const { error } = await supabase
    .from('user_favorites')
    .upsert({ user_id: userId, game, item_id: itemId, snapshot }, { onConflict: 'user_id,game,item_id', ignoreDuplicates: true });
  fail(error);
}

export async function removeFavorite(userId: string, game: GameSlug, itemId: string) {
  const { error } = await supabase.from('user_favorites').delete().eq('user_id', userId).eq('game', game).eq('item_id', itemId);
  fail(error);
}

/* ------------------------------ Carteira ------------------------------ */

export async function listWalletTx(): Promise<WalletTx[]> {
  const { data, error } = await supabase
    .from('wallet_transactions')
    .select('id, amount, kind, description, created_at')
    .order('created_at', { ascending: false })
    .limit(30);
  fail(error);
  return (data ?? []).map((t: any) => ({ ...t, amount: Number(t.amount) }));
}

/* ------------------------------ Cupons ------------------------------ */

export async function validateCoupon(code: string): Promise<{ code: string; percent: number } | null> {
  const { data, error } = await supabase.rpc('validate_coupon', { p_code: code });
  fail(error);
  const row = Array.isArray(data) ? data[0] : data;
  return row ? { code: row.code, percent: Number(row.percent) } : null;
}

export async function isStoreOwner(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_store_owner');
  if (error) return false;
  return data === true;
}

export async function listCoupons(): Promise<DbCoupon[]> {
  const { data, error } = await supabase.from('coupons').select('id, code, percent, active, created_at').order('created_at', { ascending: false });
  fail(error);
  return (data ?? []) as DbCoupon[];
}

export async function createCoupon(code: string, percent: number) {
  const { error } = await supabase.from('coupons').insert({ code: code.trim().toUpperCase(), percent, active: true });
  fail(error);
}

export async function setCouponActive(id: string, active: boolean) {
  const { error } = await supabase.from('coupons').update({ active }).eq('id', id);
  fail(error);
}

export async function deleteCoupon(id: string) {
  const { error } = await supabase.from('coupons').delete().eq('id', id);
  fail(error);
}

/* ------------------------------ Cupons V2 ------------------------------ */

export interface CouponCheck {
  ok: boolean;
  code?: string;
  kind?: 'percent' | 'fixed';
  percent?: number | null;
  amount_off?: number | null;
  discount?: number | null;
  min_purchase?: number | null;
  reason?: string;
}

const COUPON_REASONS: Record<string, string> = {
  not_found: 'Cupom não encontrado.',
  inactive: 'Este cupom está desativado.',
  archived: 'Este cupom não está mais disponível.',
  not_started: 'Este cupom ainda não começou a valer.',
  expired: 'Este cupom expirou.',
  exhausted: 'Este cupom atingiu o limite de usos.',
  already_used: 'Você já usou este cupom.',
  min_purchase: 'O valor da compra é menor que o mínimo do cupom.',
  not_eligible: 'Este cupom não vale para este jogo.',
};
export const couponReason = (c: CouponCheck) =>
  c.reason === 'min_purchase' && c.min_purchase ? `Compra mínima de R$ ${Number(c.min_purchase).toFixed(2).replace('.', ',')} para este cupom.` : COUPON_REASONS[c.reason ?? ''] ?? 'Cupom inválido.';

/** Valida o cupom para um valor e jogo (regras no banco). Cai para a validação antiga se a 003 não rodou. */
export async function checkCoupon(code: string, amount: number | null, game: GameSlug | null): Promise<CouponCheck> {
  const { data, error } = await supabase.rpc('check_coupon_for', { p_code: code, p_amount: amount, p_game: game });
  if (!error && data) {
    const d = data as Record<string, unknown>;
    return {
      ok: d.ok === true, code: d.code as string | undefined, kind: (d.kind as 'percent' | 'fixed') ?? 'percent',
      percent: d.percent === null || d.percent === undefined ? null : Number(d.percent),
      amount_off: d.amount_off === null || d.amount_off === undefined ? null : Number(d.amount_off),
      discount: d.discount === null || d.discount === undefined ? null : Number(d.discount),
      min_purchase: d.min_purchase === null || d.min_purchase === undefined ? null : Number(d.min_purchase),
      reason: d.reason as string | undefined,
    };
  }
  const legacy = await validateCoupon(code).catch(() => null);
  if (!legacy) return { ok: false, reason: 'not_found' };
  return { ok: true, code: legacy.code, kind: 'percent', percent: legacy.percent, discount: amount === null ? null : Math.round(amount * legacy.percent) / 100 };
}

export interface MyCoupon {
  id: string; code: string; name: string | null; description: string | null; kind: 'percent' | 'fixed';
  percent: number | null; amount_off: number | null; min_purchase: number | null; max_uses: number | null; uses: number;
  expires_at: string | null; starts_at: string | null; games: string[] | null; source: string | null;
  tier_name: string | null; tier_color: string | null; personal: boolean; used_by_me: boolean;
  status: 'available' | 'used' | 'expired' | 'exhausted' | 'scheduled';
}

export async function myCoupons(): Promise<MyCoupon[]> {
  const { data, error } = await supabase.rpc('my_coupons');
  fail(error);
  return ((data ?? []) as any[]).map((c) => ({
    ...c,
    percent: c.percent === null ? null : Number(c.percent),
    amount_off: c.amount_off === null ? null : Number(c.amount_off),
    min_purchase: c.min_purchase === null ? null : Number(c.min_purchase),
    uses: Number(c.uses ?? 0),
  }));
}

/* ------------------------------ Ranking e recompensas ------------------------------ */

export interface RankRow { pos: number; display_name: string | null; avatar_url: string | null; discord: string | null; tier_name: string | null; tier_color: string | null; spent: number | null }
export interface RewardTier { id: string; name: string; color: string; threshold: number; percent: number; coupon_valid_days: number | null; coupon_min_purchase: number; coupon_max_uses: number; sort: number; active: boolean }
export interface MyRanking { spent: number; position: number | null; participating: boolean; enabled: boolean | null; claims: { tier_id: string; code: string; created_at: string }[] }

export async function rankingTop10(): Promise<RankRow[]> {
  const { data, error } = await supabase.rpc('ranking_top10');
  fail(error);
  return ((data ?? []) as any[]).map((r) => ({ ...r, spent: r.spent === null ? null : Number(r.spent) }));
}

export async function myRanking(): Promise<MyRanking | null> {
  const { data, error } = await supabase.rpc('my_ranking');
  if (error || !data) return null;
  const d = data as any;
  return { spent: Number(d.spent ?? 0), position: d.position ?? null, participating: d.participating === true, enabled: d.enabled ?? null, claims: Array.isArray(d.claims) ? d.claims : [] };
}

export async function listTiers(includeInactive = false): Promise<RewardTier[]> {
  let q = supabase.from('reward_tiers').select('*').order('sort');
  if (!includeInactive) q = q.eq('active', true);
  const { data, error } = await q;
  fail(error);
  return ((data ?? []) as any[]).map((t) => ({ ...t, threshold: Number(t.threshold), coupon_min_purchase: Number(t.coupon_min_purchase) }));
}

const CLAIM_ERRORS: Record<string, string> = {
  ALREADY_CLAIMED: 'Você já resgatou este nível.',
  NOT_ELIGIBLE: 'Você ainda não alcançou este nível.',
  REWARDS_DISABLED: 'As recompensas estão pausadas no momento.',
  TIER_NOT_FOUND: 'Nível não encontrado.',
  AUTH_REQUIRED: 'Entre na sua conta para resgatar.',
};
export async function claimReward(tierId: string): Promise<{ code: string; percent: number }> {
  const { data, error } = await supabase.rpc('claim_reward', { p_tier: tierId });
  if (error) {
    const key = Object.keys(CLAIM_ERRORS).find((k) => error.message.includes(k));
    throw new Error(key ? CLAIM_ERRORS[key] : 'Não foi possível resgatar agora.');
  }
  const d = data as any;
  return { code: String(d.code), percent: Number(d.percent) };
}

/* ------------------------------ Painel do dono ------------------------------ */

export async function adminRpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message.includes('NOT_OWNER') ? 'Acesso restrito ao dono da loja.' : error.message);
  return data as T;
}

export async function adminSelect<T = any>(table: 'margin_history' | 'admin_audit' | 'coupons' | 'reward_tiers', limit = 50): Promise<T[]> {
  const order = table === 'margin_history' ? 'changed_at' : table === 'reward_tiers' ? 'sort' : 'created_at';
  const { data, error } = await supabase.from(table).select('*').order(order, { ascending: table === 'reward_tiers' }).limit(limit);
  fail(error);
  return (data ?? []) as T[];
}

export async function adminUpsertCoupon(row: Record<string, unknown>) {
  const { id, ...rest } = row;
  const res = id ? await supabase.from('coupons').update(rest).eq('id', id as string) : await supabase.from('coupons').insert(rest);
  fail(res.error);
}

export async function adminUpdateTier(id: string, patch: Partial<RewardTier>) {
  const { error } = await supabase.from('reward_tiers').update(patch).eq('id', id);
  fail(error);
}
