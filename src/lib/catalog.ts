import { accountKey } from './account';
import { parsePrice, pickPrice } from './format';
import type { Account, Order } from '../types';

export const ORDER_OPTIONS: { value: Order; label: string }[] = [
  { value: 'price_asc', label: 'Menor preço' },
  { value: 'price_desc', label: 'Maior preço' },
  { value: 'newest', label: 'Mais recentes' },
];

export const DEFAULT_ORDER: Order = 'price_asc';
export const isOrder = (v: string | null): v is Order => ORDER_OPTIONS.some((o) => o.value === v);

export const isPriceOrder = (o: Order) => o === 'price_asc' || o === 'price_desc';

/** Preço numérico do anúncio (aceita número, "129.90" ou "R$ 6,32"). */
export function priceOf(a: Account): number | null {
  const r = a as Record<string, unknown>;
  return pickPrice(a.price) ?? parsePrice(r.price_final ?? r.finalPrice ?? null);
}

/** Data de cadastro do anúncio, quando a lista traz (usada em "Novidades"). */
export function createdAtOf(a: Account): number | null {
  for (const k of ['created_at', 'createdAt', 'created', 'added_at', 'addedAt', 'published_at', 'publishedAt', 'date']) {
    const v = (a as Record<string, unknown>)[k];
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    const t = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : new Date(v).getTime();
    if (Number.isFinite(t)) return t;
  }
  return null;
}

/** Quantidade de vendas, quando o fornecedor informa (usada em "Mais vendidos"). */
export function salesOf(a: Account): number | null {
  for (const k of ['sales', 'sold_count', 'soldCount', 'sales_count', 'salesCount', 'orders_count', 'ordersCount', 'purchases_count', 'popularity']) {
    const v = (a as Record<string, unknown>)[k];
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Ordena a lista inteira (antes de paginar). Itens sem o dado usado na ordenação vão para o fim,
 * mantendo a ordem original entre si (sort estável).
 */
export function sortAccounts(list: Account[], order: Order): Account[] {
  if (order === 'relevance') return list;

  const pick =
    order === 'newest' ? createdAtOf : order === 'best_selling' ? salesOf : priceOf;
  const dir = order === 'price_asc' ? 1 : -1;

  // Sem nenhum dado, a ordem do servidor é a melhor que temos.
  if (!list.some((a) => pick(a) !== null)) return list;

  return list
    .map((a, i) => ({ a, i, v: pick(a) }))
    .sort((x, y) => {
      if (x.v === null && y.v === null) return x.i - y.i;
      if (x.v === null) return 1;
      if (y.v === null) return -1;
      return x.v === y.v ? x.i - y.i : (x.v - y.v) * dir;
    })
    .map((x) => x.a);
}

/** Junta páginas sem repetir anúncios. */
export function mergeUnique(pages: Account[][]): Account[] {
  const seen = new Set<string>();
  const out: Account[] = [];
  for (const page of pages) {
    for (const a of page) {
      const k = accountKey(a);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(a);
    }
  }
  return out;
}
