/** Faixa de cor do cupom pelo percentual (cupom de recompensa usa a cor do nível). */
export interface CouponTone { color: string; label: string }

export function couponTone(percent: number | null | undefined, tierColor?: string | null): CouponTone {
  if (tierColor && /^#[0-9a-f]{6}$/i.test(tierColor)) return { color: tierColor, label: 'nível' };
  const p = Number(percent ?? 0);
  if (p >= 50) return { color: '#EAB62F', label: 'ouro' };
  if (p > 30) return { color: '#FF8A45', label: 'laranja' };
  if (p > 20) return { color: '#8965E8', label: 'roxo' };
  if (p > 10) return { color: '#70DBC1', label: 'verde' };
  if (p > 5) return { color: '#4A9DE8', label: 'azul' };
  return { color: '#B9BEC8', label: 'prata' };
}

/** Cupom de valor fixo: usa a faixa pelo percentual equivalente quando há compra mínima, senão prata. */
export function fixedTone(amount: number | null, minPurchase: number | null): CouponTone {
  if (amount && minPurchase && minPurchase > 0) return couponTone((amount / minPurchase) * 100);
  return couponTone(1);
}
