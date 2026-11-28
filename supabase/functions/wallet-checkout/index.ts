import { createClient } from 'npm:@supabase/supabase-js@2';
// =====================================================================
// BLOCO COMUM (CORS + helpers da Legas Forn) — idêntico nas 4 funções
// =====================================================================
const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function preflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  return null;
}

/** Lê parâmetros da query string (GET) e/ou do body JSON (POST). */
async function readParams(req: Request): Promise<Record<string, string>> {
  const params: Record<string, string> = {};
  new URL(req.url).searchParams.forEach((v, k) => (params[k] = v));
  if (req.method === 'POST') {
    try {
      const body = await req.json();
      if (body && typeof body === 'object') {
        for (const [k, v] of Object.entries(body)) {
          if (v !== undefined && v !== null) params[k] = String(v);
        }
      }
    } catch {
      /* body vazio ou inválido */
    }
  }
  return params;
}

const BASE_URL = 'https://legasforn.com.br/api/v1';

const GAMES = [
  'valorant', 'fortnite', 'steam', 'roblox', 'league-of-legends', 'clash-royale',
  'genshin-impact', 'brawl-stars', 'rocket-league', 'epic-games', 'ea', 'ubisoft',
] as const;

function isValidGame(game: unknown): game is string {
  return typeof game === 'string' && (GAMES as readonly string[]).includes(game);
}

class LegasError extends Error {
  status: number;
  details: unknown;
  constructor(message: string, status = 500, details: unknown = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// ---------- Margem de revenda (markup sobre o custo do fornecedor) ----------
// Fórmula ORIGINAL preservada: preço = custo × (1 + margem/100).
// A margem vem de public.store_settings (painel do dono). Se lá estiver vazio (NULL) ou a
// tabela não existir, vale o secret de antes: LEGAS_MARGIN_PERCENT / STEAM_MARGIN_PERCENT.
let MARGIN_CACHE: { general: number | null; steam: number | null; at: number } | null = null;

async function loadMarginSettings(): Promise<void> {
  if (MARGIN_CACHE && Date.now() - MARGIN_CACHE.at < 60_000) return;
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return;
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.from('store_settings').select('margin_percent, steam_margin_percent').eq('id', 1).maybeSingle();
    if (error) throw error;
    const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
    MARGIN_CACHE = { general: num(data?.margin_percent), steam: num(data?.steam_margin_percent), at: Date.now() };
  } catch {
    MARGIN_CACHE = { general: null, steam: null, at: Date.now() };
  }
}

/** Margem em %. Prioridade: painel do dono → secret. Steam usa STEAM_MARGIN_PERCENT (padrão 70). */
function getMarginPercent(game?: string): number {
  const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (game === 'steam') {
    if (ok(MARGIN_CACHE?.steam)) return MARGIN_CACHE!.steam!;
    const st = Number(Deno.env.get('STEAM_MARGIN_PERCENT') ?? 70);
    return Number.isFinite(st) && st >= 0 ? st : 70;
  }
  if (ok(MARGIN_CACHE?.general)) return MARGIN_CACHE!.general!;
  const n = Number(Deno.env.get('LEGAS_MARGIN_PERCENT'));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** price * (1 + margem/100), arredondado para 2 casas decimais. */
function applyMargin(basePrice: number, game?: string): number {
  const final = basePrice * (1 + getMarginPercent(game) / 100);
  return Math.round((final + Number.EPSILON) * 100) / 100;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const normalized = value.includes(',') ? value.replace(/\./g, '').replace(',', '.') : value;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

const PRICE_KEYS_TO_REMOVE = [
  'price', 'originalPrice', 'original_price', 'basePrice', 'base_price',
  'cost', 'costPrice', 'cost_price', 'wholesalePrice', 'wholesale_price',
];

/** Troca o preço base pelo final (com margem) e remove qualquer preço original. */
function withMargin(account: Record<string, any>, game?: string): Record<string, any> {
  const base = toNumber(account.price);
  const clean: Record<string, any> = { ...account };
  for (const key of PRICE_KEYS_TO_REMOVE) delete clean[key];
  clean.price = Number.isFinite(base) ? applyMargin(base, game) : null;
  return clean;
}

const SENSITIVE_KEYS = /(password|senha|credential|credencia|login|secret|token)/i;

/** Remove campos sensíveis que nunca devem aparecer antes da compra. */
function stripSensitive(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!SENSITIVE_KEYS.test(k)) out[k] = v;
  }
  return out;
}

interface LegasRequest {
  method?: 'GET' | 'POST';
  query?: Record<string, string | number | undefined | null>;
  body?: unknown;
  headers?: Record<string, string>;
}

async function legasFetch(path: string, opts: LegasRequest = {}): Promise<any> {
  const { method = 'GET', query, body, headers = {} } = opts;
  const apiKey = Deno.env.get('LEGAS_API_KEY');
  if (!apiKey) throw new LegasError('LEGAS_API_KEY não configurada nas Secrets.', 500);

  const url = new URL(BASE_URL + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }

  const res = await fetch(url.toString(), {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const message = data?.message || data?.error?.message || data?.error || `Erro ${res.status} na API Legas Forn`;
    throw new LegasError(typeof message === 'string' ? message : 'Erro na API Legas Forn', res.status, data);
  }
  return data;
}

/** Extrai a lista de itens independente do formato do envelope. */
function extractList(data: any): any[] {
  if (Array.isArray(data)) return data;
  for (const key of ['data', 'items', 'accounts', 'orders', 'results']) {
    if (Array.isArray(data?.[key])) return data[key];
  }
  return [];
}

/** Primeiro valor definido entre vários nomes possíveis de campo (aceita "a.b"). */
function pick(obj: any, keys: string[]): any {
  for (const k of keys) {
    const v = k.split('.').reduce((acc: any, part) => acc?.[part], obj);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return null;
}

function errorResponse(err: unknown): Response {
  if (err instanceof LegasError) return json({ error: err.message, details: err.details }, err.status);
  console.error(err);
  return json({ error: 'Erro interno inesperado.' }, 500);
}

// =====================================================================
// FUNÇÃO
// =====================================================================

// ---------- Autenticação do cliente (Supabase) ----------
function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
}

/** Valida o token do cliente logado. Retorna null se não houver login válido. */
async function getUser(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return null;
  const admin = adminClient();
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return null;
  return { user: data.user, admin };
}

const NEED_LOGIN = () => json({ error: 'Entre na sua conta para continuar.', code: 'AUTH_REQUIRED' }, 401);

// ---------- Snapshot público do anúncio (para "Detalhes da conta" e favoritos após a venda) ----------
const SOLD_STATUS = /^(sold|closed|deleted|unavailable|vendid[ao]|indispon)/i;
function looksUnavailable(acc: Record<string, any> | null | undefined): boolean {
  if (!acc) return true;
  if (acc.sold === true || acc.isSold === true || acc.is_sold === true) return true;
  if (acc.available === false || acc.isAvailable === false) return true;
  const st = [acc.status, acc.item_state, acc.itemState, acc.state].find((x) => typeof x === 'string');
  return typeof st === 'string' && SOLD_STATUS.test(st);
}

/** Só dados públicos do anúncio: sem custo do fornecedor e sem nada sensível. */
function publicSnapshot(acc: Record<string, any>, skins: any[], game: string, displayPrice: number | null) {
  const clean = stripSensitive(withMargin(acc, game));
  clean.price = displayPrice;
  const items = Array.isArray(skins)
    ? skins.slice(0, 600).map((s) => (s && typeof s === 'object' ? stripSensitive(s) : s))
    : [];
  return { account: clean, skins: items, game, captured_at: new Date().toISOString() };
}

const TERMS_VERSION_FALLBACK = '2026-11-28';

const WALLET_ERRORS: Record<string, [number, string]> = {
  INSUFFICIENT_BALANCE: [402, 'Saldo insuficiente para esta compra.'],
  ACCOUNT_ALREADY_SOLD: [409, 'Esta conta já foi vendida.'],
  PRICE_UNAVAILABLE: [409, 'O preço desta conta não está disponível agora.'],
  BELOW_COST: [409, 'Este desconto não pode ser aplicado a esta conta.'],
  INVALID_TOTAL: [409, 'Valor do pedido inválido.'],
  PROFILE_NOT_FOUND: [404, 'Perfil não encontrado. Entre de novo.'],
  COUPON_NOT_FOUND: [400, 'Cupom inválido.'],
  COUPON_INACTIVE: [400, 'Este cupom está desativado.'],
  COUPON_NOT_STARTED: [400, 'Este cupom ainda não começou a valer.'],
  COUPON_EXPIRED: [400, 'Este cupom expirou.'],
  COUPON_EXHAUSTED: [400, 'Este cupom atingiu o limite de usos.'],
  COUPON_ALREADY_USED: [400, 'Você já usou este cupom.'],
  COUPON_NOT_ELIGIBLE: [400, 'Este cupom não vale para este jogo.'],
  COUPON_MIN_PURCHASE: [400, 'Esta compra não atinge o valor mínimo do cupom.'],
};

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  try {
    const auth = await getUser(req);
    if (!auth) return NEED_LOGIN();
    await loadMarginSettings();

    const p = await readParams(req);
    const accountId = p.accountId?.trim();
    if (!accountId || !/^[\w.-]{1,128}$/.test(accountId)) return json({ error: 'Parâmetro "accountId" inválido.' }, 400);
    if (!isValidGame(p.game)) return json({ error: 'Parâmetro "game" inválido.' }, 400);
    if (String(p.termsAccepted ?? '') !== 'true') return json({ error: 'Aceite os Termos de Compra para continuar.', code: 'TERMS_REQUIRED' }, 400);
    const termsVersion = (p.termsVersion || TERMS_VERSION_FALLBACK).toString().slice(0, 40);
    const coupon = p.coupon ? String(p.coupon).trim().slice(0, 64) : null;

    // Preço e disponibilidade SEMPRE do fornecedor (nunca do navegador).
    const [accRes, skinsRes] = await Promise.allSettled([
      legasFetch(`/accounts/${encodeURIComponent(accountId)}`, { query: { game: p.game } }),
      legasFetch(`/accounts/${encodeURIComponent(accountId)}/skins`, { query: { game: p.game } }),
    ]);
    if (accRes.status === 'rejected') {
      const e = accRes.reason;
      if (e instanceof LegasError && e.status === 404) return json({ error: 'Esta conta não está mais disponível.', code: 'ACCOUNT_UNAVAILABLE' }, 409);
      throw e;
    }
    const acc = accRes.value?.data && !Array.isArray(accRes.value.data) ? accRes.value.data : accRes.value;
    if (looksUnavailable(acc)) return json({ error: 'Esta conta não está mais disponível.', code: 'ACCOUNT_UNAVAILABLE' }, 409);
    const skins = skinsRes.status === 'fulfilled' ? extractList(skinsRes.value) : [];

    const cost = toNumber(acc?.price);
    if (!Number.isFinite(cost) || cost <= 0) return json({ error: 'O preço desta conta não está disponível agora.', code: 'PRICE_UNAVAILABLE' }, 409);
    const margin = getMarginPercent(p.game);
    const price = applyMargin(cost, p.game);
    const title = (p.title || `Conta #${accountId}`).toString().slice(0, 140);
    const externalRef = `saldo-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

    // 1) Débito atômico (trava saldo, cupom e a conta; registra pedido e movimentação).
    const { data: rpc, error: rpcErr } = await auth.admin.rpc('wallet_purchase_v2', {
      p_user: auth.user.id, p_game: p.game, p_account_id: accountId, p_title: title, p_price: price, p_cost: cost,
      p_margin: margin, p_coupon: coupon, p_external_ref: externalRef,
      p_snapshot: publicSnapshot(acc, skins, p.game, price), p_terms_version: termsVersion,
    });
    if (rpcErr) {
      const code = Object.keys(WALLET_ERRORS).find((k) => rpcErr.message?.includes(k));
      if (code) return json({ error: WALLET_ERRORS[code][1], code }, WALLET_ERRORS[code][0]);
      console.error('wallet_purchase_v2 falhou:', rpcErr.code);
      return json({ error: 'Não foi possível concluir o pagamento com saldo.' }, 500);
    }
    const orderRowId = rpc?.orderId as string;

    // 2) Compra no fornecedor com a MESMA referência (idempotente).
    try {
      const checkout = await legasFetch('/checkout', {
        method: 'POST',
        headers: { 'Idempotency-Key': externalRef },
        body: { accountId, game: p.game, externalRef },
      });
      const c = checkout?.data && !Array.isArray(checkout.data) ? checkout.data : checkout;
      const supplierOrderId = pick(c, ['orderId', 'order_id', 'order.id', 'id']);
      await auth.admin.from('supplier_purchases').upsert({ order_id: orderRowId, supplier_order_id: supplierOrderId ? String(supplierOrderId) : null, checkout: c });
      await auth.admin.from('user_orders').update({
        order_id: supplierOrderId ? String(supplierOrderId) : null,
        supplier_status: 'awaiting_supplier_payment',
      }).eq('id', orderRowId);
      await auth.admin.from('order_events').insert({ order_id: orderRowId, user_id: auth.user.id, kind: 'note', message: 'Compra registrada no fornecedor; aguardando a entrega.' });
    } catch (e) {
      // Fornecedor recusou (vendida, indisponível...): estorna o saldo na hora.
      const msg = e instanceof LegasError ? e.message : 'Fornecedor indisponível';
      const { error: refundErr } = await auth.admin.rpc('wallet_refund', { p_order: orderRowId });
      await auth.admin.from('user_orders').update({ last_error: msg.slice(0, 300), supplier_status: 'failed' }).eq('id', orderRowId);
      await auth.admin.from('order_events').insert({
        order_id: orderRowId, user_id: auth.user.id, kind: refundErr ? 'supplier_error' : 'refunded',
        message: refundErr ? 'Falha no fornecedor; estorno pendente com o suporte.' : 'Fornecedor recusou a compra; saldo devolvido.',
      });
      if (refundErr) console.error('Estorno automático falhou para o pedido', orderRowId);
      return json({
        error: refundErr ? 'A compra no fornecedor falhou. Seu pedido foi enviado ao suporte para estorno.' : 'Esta conta não pôde ser comprada no fornecedor. O saldo foi devolvido.',
        code: 'SUPPLIER_FAILED', refunded: !refundErr, orderId: orderRowId,
      }, 409);
    }

    return json({ ...rpc, serverTime: new Date().toISOString() });
  } catch (err) {
    return errorResponse(err);
  }
});
