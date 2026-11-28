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

const PAID = new Set([
  'paid', 'approved', 'completed', 'delivered', 'fulfilled', 'success',
  'pago', 'aprovado', 'entregue', 'concluido', 'concluído',
]);
const FAILED = new Set([
  'expired', 'cancelled', 'canceled', 'failed', 'refunded', 'rejected',
  'expirado', 'cancelado', 'falhou', 'reembolsado',
]);

function normalizeStatus(raw: unknown): 'paid' | 'failed' | 'pending' {
  const s = String(raw ?? '').toLowerCase().trim();
  if (PAID.has(s)) return 'paid';
  if (FAILED.has(s)) return 'failed';
  return 'pending';
}

/** Registra um evento do pedido (ignora se a migração 003 ainda não foi aplicada). */
async function logEvent(admin: any, orderId: string, userId: string, kind: string, message: string) {
  try {
    await admin.from('order_events').insert({ order_id: orderId, user_id: userId, kind, message });
  } catch {
    /* tabela ausente: segue */
  }
}

/** Favorita automaticamente a conta comprada, com o snapshot do anúncio. Sem duplicar. */
async function favoritePurchased(admin: any, row: any, userId: string) {
  try {
    const snap = row.listing_snapshot?.account ?? {};
    const snapshot = {
      title: row.title ?? snap.title ?? null,
      image: snap.image ?? snap.imageUrl ?? snap.image_url ?? null,
      price: row.final_price ?? null,
      purchased: true,
      order_row_id: row.id,
    };
    const { data: fav } = await admin
      .from('user_favorites').select('id').eq('user_id', userId).eq('game', row.game).eq('item_id', row.account_id).maybeSingle();
    if (fav) {
      await admin.from('user_favorites').update({ order_id: row.id, snapshot }).eq('id', fav.id);
    } else {
      await admin.from('user_favorites').insert({ user_id: userId, game: row.game, item_id: row.account_id, snapshot, order_id: row.id });
    }
  } catch {
    /* coluna order_id ausente (sem 003): não bloqueia a entrega */
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  try {
    const auth = await getUser(req);
    if (!auth) return NEED_LOGIN();

    const p = await readParams(req);
    const orderId = p.orderId?.trim();
    const externalRef = p.externalRef?.trim();
    if (!orderId && !externalRef) return json({ error: 'Informe "orderId" ou "externalRef".' }, 400);

    // O pedido precisa ser deste cliente. "*" funciona com ou sem as colunas da migração 003.
    let q = auth.admin.from('user_orders').select('*').eq('user_id', auth.user.id);
    q = externalRef ? q.eq('external_ref', externalRef) : q.eq('order_id', orderId!);
    const { data: row } = await q.maybeSingle();
    if (!row) return json({ status: 'pending', found: false });

    // Já entregue: devolve o que foi salvo, sem consultar o fornecedor de novo (evita entrega duplicada).
    if (row.status === 'delivered' && row.delivery) {
      return json({ status: 'paid', found: true, delivered: true, credentials: row.delivery });
    }
    if (!row.order_id && !orderId && !row.external_ref) return json({ status: row.status === 'paid' ? 'paid' : 'pending', found: true });

    const lookupId = row.order_id || orderId;
    const data = await legasFetch('/orders', { query: { id: lookupId, orderId: lookupId, externalRef: row.external_ref } });

    let candidates = extractList(data);
    if (!candidates.length && data && typeof data === 'object' && !Array.isArray(data)) {
      candidates = [data?.data && !Array.isArray(data.data) ? data.data : data];
    }

    const order = candidates.find((o) => {
      const oid = String(pick(o, ['id', 'orderId', 'order_id']) ?? '');
      const oref = String(pick(o, ['externalRef', 'external_ref']) ?? '');
      return (row.order_id && oid === String(row.order_id)) || (row.external_ref && oref === row.external_ref);
    });
    if (!order) return json({ status: row.status === 'paid' ? 'paid' : 'pending', found: true });

    const rawStatus = pick(order, ['status', 'paymentStatus', 'payment_status']);
    const status = normalizeStatus(rawStatus);
    const isWallet = row.payment_method === 'wallet';

    if (status === 'failed') {
      if (isWallet) {
        // Cliente já pagou com saldo: NÃO cancela sozinho. Marca para o dono conciliar/estornar.
        await auth.admin.from('user_orders').update({ supplier_status: 'failed', last_error: `Fornecedor: ${String(rawStatus ?? 'falhou')}` }).eq('id', row.id);
        await logEvent(auth.admin, row.id, auth.user.id, 'supplier_error', 'Compra no fornecedor não concluída; aguardando o suporte.');
        return json({ status: 'paid', found: true, rawStatus, supplierFailed: true });
      }
      await auth.admin.from('user_orders').update({ status: 'failed' }).eq('id', row.id).eq('status', 'pending');
      return json({ status, found: true, rawStatus });
    }
    if (status !== 'paid') return json({ status: isWallet ? 'paid' : status, found: true, rawStatus });

    const credentials = pick(order, [
      'credentials', 'delivery.credentials', 'delivery',
      'account.credentials', 'deliveredAccount', 'account',
    ]);
    const now = new Date().toISOString();
    const firstPaid = row.status === 'pending' || row.status === 'failed';

    if (credentials !== null) {
      // Só grava a entrega se ainda não houver uma salva (idempotente).
      const upd: Record<string, unknown> = { status: 'delivered', delivery: credentials, delivered_at: now };
      if ('paid_at' in row && !row.paid_at) upd.paid_at = now;
      if ('supplier_status' in row) upd.supplier_status = 'delivered';
      const { data: changed } = await auth.admin.from('user_orders').update(upd).eq('id', row.id).is('delivery', null).select('id');
      if (changed && changed.length) {
        if (firstPaid) await logEvent(auth.admin, row.id, auth.user.id, 'paid', 'Pagamento confirmado');
        await logEvent(auth.admin, row.id, auth.user.id, 'delivered', 'Conta entregue');
        await favoritePurchased(auth.admin, row, auth.user.id);
      }
    } else if (firstPaid) {
      const upd: Record<string, unknown> = { status: 'paid' };
      if ('paid_at' in row) upd.paid_at = now;
      if ('supplier_status' in row) upd.supplier_status = 'processing';
      const { data: changed } = await auth.admin.from('user_orders').update(upd).eq('id', row.id).in('status', ['pending', 'failed']).select('id');
      if (changed && changed.length) {
        await logEvent(auth.admin, row.id, auth.user.id, 'paid', 'Pagamento confirmado; aguardando a entrega do fornecedor');
        await favoritePurchased(auth.admin, row, auth.user.id);
      }
    }

    return json({ status: 'paid', found: true, rawStatus, delivered: credentials !== null, credentials });
  } catch (err) {
    return errorResponse(err);
  }
});
