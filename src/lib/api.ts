import { supabase } from './supabase';
import type {
  AccountDetailsResponse,
  WalletCheckoutResponse,
  CatalogParams,
  CatalogResponse,
  CheckoutResponse,
  GameSlug,
  MailboxResponse,
  OrderStatusResponse,
} from '../types';

const BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

type Query = Record<string, string | number | undefined | null>;

/** Erro de chamada às funções, com o código devolvido pelo servidor (ex.: AUTH_REQUIRED). */
export class ApiError extends Error {
  code: string | null;
  data: any;
  status: number | null;
  constructor(message: string, code: string | null = null, data: any = null, status: number | null = null) {
    super(message);
    this.code = code;
    this.data = data;
    this.status = status;
  }
}

async function authToken(): Promise<string> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? KEY;
  } catch {
    return KEY;
  }
}

async function call<T>(
  fn: string,
  opts: { method?: 'GET' | 'POST'; query?: Query; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const { method = 'GET', query, body, signal } = opts;

  if (!import.meta.env.VITE_SUPABASE_URL || !KEY) {
    throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis de ambiente.');
  }

  const url = new URL(`${BASE}/${fn}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }

  const token = await authToken();
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method,
      signal,
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new ApiError('Sem conexão com o servidor. Verifique a internet e tente de novo.', 'NETWORK', null, 0);
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* resposta sem JSON */
  }

  if (!res.ok) {
    throw new ApiError(data?.error || data?.message || `Erro ${res.status}. Tente novamente.`, data?.code ?? null, data, res.status);
  }
  return data as T;
}

export function fetchCatalog(params: CatalogParams, signal?: AbortSignal) {
  return call<CatalogResponse>('catalog', {
    query: {
      game: params.game,
      page: params.page,
      perPage: params.perPage,
      priceFrom: params.priceFrom,
      priceTo: params.priceTo,
      order: params.order,
    },
    signal,
  });
}

export function fetchAccountDetails(id: string | number, game: GameSlug, signal?: AbortSignal) {
  return call<AccountDetailsResponse>('account-details', { query: { id: String(id), game }, signal });
}

/** Dados do aceite dos Termos (obrigatório: o servidor recusa a compra sem ele). */
export interface TermsAcceptance {
  termsAccepted: boolean;
  termsVersion: string;
}

export function createCheckout(accountId: string | number, game: GameSlug, title: string | undefined, terms: TermsAcceptance) {
  return call<CheckoutResponse>('create-checkout', {
    method: 'POST',
    body: { accountId: String(accountId), game, title, termsAccepted: terms.termsAccepted ? 'true' : 'false', termsVersion: terms.termsVersion },
  });
}

/** Lê os e-mails recentes (e o código mais novo) do e-mail entregue no pedido. */
export function fetchMailbox(orderRowId: string) {
  return call<MailboxResponse>('read-mailbox', { method: 'POST', body: { id: orderRowId } });
}

/** Cria o depósito por PIX na carteira (mínimo R$ 5,00). */
export function createDeposit(amount: number) {
  return call<{ copyPaste?: string; qrCodeImage?: string }>('create-deposit', { method: 'POST', body: { amount } });
}

export function fetchOrderStatus(order: { orderId?: string | null; externalRef?: string | null }) {
  return call<OrderStatusResponse>('check-order', {
    query: { orderId: order.orderId ?? undefined, externalRef: order.externalRef ?? undefined },
  });
}

/**
 * Compra paga com o saldo da carteira. A Edge Function `wallet-checkout` chama a RPC
 * `wallet_purchase` (service role), que trava o saldo, valida o cupom, debita e registra o pedido.
 * O navegador nunca debita saldo nem grava pedidos por conta própria.
 */
export function walletCheckout(accountId: string | number, game: GameSlug, title: string | undefined, coupon: string | null, terms: TermsAcceptance) {
  return call<WalletCheckoutResponse>('wallet-checkout', {
    method: 'POST',
    body: { accountId: String(accountId), game, title, coupon: coupon ?? undefined, termsAccepted: terms.termsAccepted ? 'true' : 'false', termsVersion: terms.termsVersion },
  });
}

/** Ações do painel (o servidor confere se quem chama é dono da loja). */
export function adminAction<T = any>(action: 'wallet_queue' | 'refund', payload: Record<string, unknown> = {}) {
  return call<T>('admin-actions', { method: 'POST', body: { action, ...payload } });
}
