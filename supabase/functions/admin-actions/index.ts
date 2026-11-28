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

/** Dono da loja = e-mail autenticado presente em public.store_owners (nunca vem do navegador). */
async function requireOwner(auth: { user: any; admin: any }): Promise<boolean> {
  const email = String(auth.user.email ?? '').toLowerCase();
  if (!email) return false;
  const { data } = await auth.admin.from('store_owners').select('email').ilike('email', email).maybeSingle();
  return Boolean(data);
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  try {
    const auth = await getUser(req);
    if (!auth) return NEED_LOGIN();
    if (!(await requireOwner(auth))) return json({ error: 'Acesso restrito.' }, 403);

    const p = await readParams(req);
    const action = p.action;

    // Compras pagas com saldo aguardando o fornecedor (para pagar o Pix do fornecedor ou estornar).
    if (action === 'wallet_queue') {
      const { data, error } = await auth.admin
        .from('user_orders')
        .select('id, title, game, account_id, final_price, cost_price, created_at, paid_at, supplier_status, last_error, order_id, external_ref')
        .eq('payment_method', 'wallet')
        .eq('status', 'paid')
        .order('created_at', { ascending: true })
        .limit(100);
      if (error) return json({ error: 'Não foi possível listar.' }, 500);
      const ids = (data ?? []).map((o: any) => o.id);
      const { data: sp } = ids.length
        ? await auth.admin.from('supplier_purchases').select('order_id, supplier_order_id, checkout').in('order_id', ids)
        : { data: [] as any[] };
      const byId = new Map((sp ?? []).map((x: any) => [x.order_id, x]));
      const rows = (data ?? []).map((o: any) => {
        const s: any = byId.get(o.id);
        const c = s?.checkout ?? null;
        return {
          ...o,
          supplier_order_id: s?.supplier_order_id ?? null,
          supplier_pix: c ? pick(c, ['pix.copyPaste', 'pix.copiaECola', 'pix.emv', 'copyPaste', 'copiaECola', 'emv', 'payload']) : null,
          supplier_amount: c ? toNumber(pick(c, ['pix.amount', 'amount', 'total', 'value', 'price'])) : null,
          supplier_expires_at: c ? pick(c, ['pix.expiresAt', 'pix.expires_at', 'expiresAt', 'expires_at']) : null,
        };
      });
      return json({ orders: rows });
    }

    // Estorno de compra paga com saldo (devolve saldo, cancela pedido, libera cupom). Idempotente pela RPC.
    if (action === 'refund') {
      const id = String(p.orderId ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Pedido inválido.' }, 400);
      const { data, error } = await auth.admin.rpc('wallet_refund', { p_order: id });
      if (error) {
        const code = /ORDER_NOT_REFUNDABLE/.test(error.message) ? 'ORDER_NOT_REFUNDABLE' : /ORDER_NOT_FOUND/.test(error.message) ? 'ORDER_NOT_FOUND' : 'REFUND_FAILED';
        return json({ error: code === 'ORDER_NOT_REFUNDABLE' ? 'Este pedido não pode ser estornado (já entregue ou não foi pago com saldo).' : 'Não foi possível estornar.', code }, 409);
      }
      const { data: o } = await auth.admin.from('user_orders').select('user_id').eq('id', id).maybeSingle();
      await auth.admin.from('order_events').insert({ order_id: id, user_id: o?.user_id ?? null, kind: 'refunded', message: 'Estornado pelo suporte; saldo devolvido.' });
      return json({ ok: true, ...data });
    }

    return json({ error: 'Ação desconhecida.' }, 400);
  } catch (err) {
    return errorResponse(err);
  }
});
