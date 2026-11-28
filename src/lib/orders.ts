import type { DbOrder, StoredOrder } from '../types';
import { checkoutPrice } from './format';

export type DisplayStatus = 'pending' | 'paid' | 'delivered' | 'expired';

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  pending: 'Aguardando pagamento',
  paid: 'Pago · entregando',
  delivered: 'Entregue',
  expired: 'Pix expirado',
};

type OrderForDisplay = Pick<DbOrder | StoredOrder, 'status' | 'checkout'>;

export function pixDeadline(order: Pick<OrderForDisplay, 'checkout'>): number | null {
  const expiresAt = order.checkout?.expiresAt;
  const timestamp = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function displayStatus(order: OrderForDisplay, now = Date.now()): DisplayStatus {
  if (order.status === 'paid' || order.status === 'delivered') return order.status;
  if (order.status !== 'pending') return 'expired';
  const deadline = pixDeadline(order);
  return deadline !== null && deadline <= now ? 'expired' : 'pending';
}

export function formatCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function orderTotals(orders: DbOrder[]) {
  let count = 0;
  let delivered = 0;
  let invested = 0;

  for (const order of orders) {
    if (order.status !== 'paid' && order.status !== 'delivered') continue;
    count += 1;
    if (order.status === 'delivered') delivered += 1;
    invested += checkoutPrice(order.checkout, order.final_price) ?? 0;
  }

  return { count, delivered, invested };
}
