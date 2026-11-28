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
    if (!accountId || !/^[\w.-]{1,128}$/.test(accountId)) {
      return json({ error: 'Parâmetro "accountId" inválido ou ausente.' }, 400);
    }
    if (!isValidGame(p.game)) {
      return json({ error: 'Parâmetro "game" inválido ou ausente.', allowed: GAMES }, 400);
    }
    // Aceite dos Termos de Compra é obrigatório e fica registrado no pedido.
    if (String(p.termsAccepted ?? '') !== 'true') {
      return json({ error: 'Aceite os Termos de Compra para continuar.', code: 'TERMS_REQUIRED' }, 400);
    }
    const termsVersion = (p.termsVersion || TERMS_VERSION_FALLBACK).toString().slice(0, 40);

    // Não cria outra cobrança se este cliente já tem um Pix válido para a mesma conta.
    const { data: existing } = await auth.admin
      .from('user_orders')
      .select('id, checkout, status, created_at')
      .eq('user_id', auth.user.id)
      .eq('game', p.game)
      .eq('account_id', accountId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1);
    const prev = existing?.[0];
    if (prev?.checkout) {
      const exp = prev.checkout.expiresAt ? Date.parse(prev.checkout.expiresAt) : Date.parse(prev.created_at) + 10 * 60_000;
      if (Number.isFinite(exp) && exp > Date.now() + 15_000) return json({ ...prev.checkout, reused: true, saved: true });
    }

    // A conta já foi vendida por aqui?
    const { data: sold } = await auth.admin
      .from('user_orders')
      .select('id')
      .eq('game', p.game)
      .eq('account_id', accountId)
      .in('status', ['paid', 'delivered'])
      .limit(1);
    if (sold && sold.length) return json({ error: 'Esta conta já foi vendida.', code: 'ACCOUNT_UNAVAILABLE' }, 409);

    // Revalida no fornecedor: disponibilidade e preço ATUAL (o navegador nunca define o preço).
    const [accRes, skinsRes] = await Promise.allSettled([
      legasFetch(`/accounts/${encodeURIComponent(accountId)}`, { query: { game: p.game } }),
      legasFetch(`/accounts/${encodeURIComponent(accountId)}/skins`, { query: { game: p.game } }),
    ]);
    if (accRes.status === 'rejected') {
      const e = accRes.reason;
      if (e instanceof LegasError && e.status === 404) return json({ error: 'Esta conta não está mais disponível.', code: 'ACCOUNT_UNAVAILABLE' }, 409);
      throw e;
    }
    const accRaw = accRes.value;
    const acc = accRaw?.data && !Array.isArray(accRaw.data) ? accRaw.data : accRaw;
    if (looksUnavailable(acc)) return json({ error: 'Esta conta não está mais disponível.', code: 'ACCOUNT_UNAVAILABLE' }, 409);
    const skins = skinsRes.status === 'fulfilled'
      ? (extractList(skinsRes.value).length ? extractList(skinsRes.value) : (Array.isArray(skinsRes.value?.skins) ? skinsRes.value.skins : []))
      : [];

    const basePrice = toNumber(acc?.price);
    const marginPercent = getMarginPercent(p.game);
    const displayPrice = Number.isFinite(basePrice) ? applyMargin(basePrice, p.game) : null;

    const externalRef = `pedido-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

    const checkout = await legasFetch('/checkout', {
      method: 'POST',
      // Mesma chave para a mesma referência: um reenvio não gera duas cobranças no fornecedor.
      headers: { 'Idempotency-Key': externalRef },
      body: { accountId, game: p.game, externalRef },
    });
    const c = checkout?.data && !Array.isArray(checkout.data) ? checkout.data : checkout;

    const orderId = pick(c, ['orderId', 'order_id', 'order.id', 'id']);
    const qrCodeImage = pick(c, [
      'pix.qrCodeBase64', 'pix.qr_code_base64', 'pix.qrCodeImage', 'pix.qrCode',
      'qrCodeBase64', 'qr_code_base64', 'qrCodeImage', 'qrCode', 'qr_code',
    ]);
    const copyPaste = pick(c, [
      'pix.copyPaste', 'pix.copiaECola', 'pix.copia_e_cola', 'pix.emv', 'pix.payload', 'pix.code',
      'copyPaste', 'copiaECola', 'copia_e_cola', 'pixCopiaECola', 'emv', 'payload',
    ]);
    const expiresAt = pick(c, ['pix.expiresAt', 'pix.expires_at', 'expiresAt', 'expires_at']);
    const chargedAmount = toNumber(pick(c, ['pix.amount', 'amount', 'total', 'value', 'price']));

    if (!copyPaste && !qrCodeImage) {
      console.error('Resposta inesperada do checkout (sem dados de Pix). Ref:', externalRef);
      return json({ error: 'O fornecedor não retornou os dados do Pix. Tente novamente.' }, 502);
    }

    const result = {
      orderId,
      externalRef: pick(c, ['externalRef', 'external_ref']) ?? externalRef,
      accountId,
      game: p.game,
      displayPrice,
      chargedAmount: Number.isFinite(chargedAmount) ? chargedAmount : null,
      qrCodeImage,
      copyPaste,
      expiresAt,
      serverTime: new Date().toISOString(),
    };

    // Registra o pedido (só a função grava em user_orders).
    const title = (p.title || `Conta #${accountId}`).toString().slice(0, 140);
    const base = {
      user_id: auth.user.id,
      external_ref: result.externalRef,
      order_id: orderId ? String(orderId) : null,
      game: p.game,
      account_id: accountId,
      title,
      status: 'pending',
      final_price: displayPrice,
      checkout: result,
    };
    const extended = {
      ...base,
      payment_method: 'pix',
      listing_snapshot: publicSnapshot(acc, skins, p.game, displayPrice),
      cost_price: Number.isFinite(basePrice) ? basePrice : null,
      margin_percent: marginPercent,
      terms_version: termsVersion,
      terms_accepted_at: new Date().toISOString(),
    };
    let ins = await auth.admin.from('user_orders').insert(extended).select('id').maybeSingle();
    // Banco ainda sem a migração 003: grava no formato antigo (nada se perde do fluxo atual).
    if (ins.error && /column|schema cache/i.test(ins.error.message)) {
      ins = await auth.admin.from('user_orders').insert(base).select('id').maybeSingle();
    }
    if (ins.error) console.error('Falha ao salvar pedido:', ins.error.message);
    else if (ins.data?.id) {
      await auth.admin.from('order_events').insert({ order_id: ins.data.id, user_id: auth.user.id, kind: 'created', message: 'Pix gerado' }).then(() => undefined, () => undefined);
    }

    return json({ ...result, saved: !ins.error });
  } catch (err) {
    return errorResponse(err);
  }
});
