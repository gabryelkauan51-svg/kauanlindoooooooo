import { PIX_WINDOW_MINUTES } from './config';
import type { DbOrder } from '../types';

export type DisplayStatus = 'pending' | 'paid' | 'delivered' | 'expired';

/** Prazo para pagar o Pix de um pedido. */
export const PIX_WINDOW_MS = PIX_WINDOW_MINUTES * 60 * 1000;

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  pending: 'Aguardando Pagamento',
  paid: 'Pago · entregando',
  delivered: 'Entregue',
  expired: 'Pix expirado',
};

/**
 * Momento em que o Pix do pedido deixa de valer.
 * Usa o `expiresAt` do checkout quando existe; senão, PIX_WINDOW_MINUTES após a criação do pedido.
 * O menor dos dois vale. Depois do prazo o pedido continua sendo conferido (pagamento atrasado é liberado).
 */
export function pixDeadline(o: Pick<DbOrder, 'checkout' | 'created_at'>): number | null {
  const created = Date.parse(o.created_at ?? '');
  const byWindow = Number.isFinite(created) ? created + PIX_WINDOW_MS : NaN;
  const byCheckout = o.checkout?.expiresAt ? Date.parse(o.checkout.expiresAt) : NaN;
  const options = [byWindow, byCheckout].filter((n) => Number.isFinite(n));
  return options.length ? Math.min(...options) : null;
}

/** Pedido ainda pendente no banco mas que vale conferir (pagamento pode ter chegado depois do prazo). */
export function needsLateCheck(o: Pick<DbOrder, 'status' | 'created_at' | 'checkout'>, now = Date.now()): boolean {
  if (o.status !== 'pending' || !o.checkout?.externalRef) return false;
  const created = Date.parse(o.created_at ?? '');
  return Number.isFinite(created) && now - created < 6 * 60 * 60 * 1000;
}

export function displayStatus(o: Pick<DbOrder, 'status' | 'checkout' | 'created_at'>, now = Date.now()): DisplayStatus {
  if (o.status === 'delivered') return 'delivered';
  if (o.status === 'paid') return 'paid';
  if (o.status === 'failed') return 'expired';
  const deadline = pixDeadline(o);
  if (deadline !== null && deadline <= now) return 'expired';
  return 'pending';
}

/** Resumo para os cards da área de compras. */
export function orderTotals(orders: DbOrder[]) {
  const paid = orders.filter((o) => o.status === 'paid' || o.status === 'delivered');
  return {
    count: orders.length,
    delivered: orders.filter((o) => o.status === 'delivered').length,
    invested: paid.reduce((sum, o) => sum + (typeof o.final_price === 'number' && Number.isFinite(o.final_price) ? o.final_price : 0), 0),
  };
}

/** "29:41" a partir de milissegundos restantes. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
