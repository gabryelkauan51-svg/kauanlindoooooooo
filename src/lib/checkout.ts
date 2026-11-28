import { PIX_WINDOW_MINUTES } from './config';
import type { CheckoutResponse } from '../types';

/** (11) 98765-4321 — aceita só dígitos e formata enquanto digita. */
export function maskWhatsapp(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
export const whatsappOk = (v: string) => v === '' || /^\d{10,11}$/.test(v.replace(/\D/g, ''));

/** Prazo do Pix pela hora do servidor (corrige relógio errado do aparelho). */
export function pixDeadline(c: CheckoutResponse | null, createdAt?: string | null, now = Date.now()): { deadline: number; offset: number } | null {
  if (!c) return null;
  const server = c.serverTime ? Date.parse(c.serverTime) : NaN;
  // A diferença de relógio só é medida numa resposta recém-chegada (até 2 min).
  // Pix retomado do histórico tem serverTime antigo: aí não há como medir, offset = 0.
  const fresh = Number.isFinite(server) && !c.reused && Math.abs(server - now) < 120_000;
  const offset = fresh ? server - now : 0;
  const exp = c.expiresAt ? Date.parse(c.expiresAt) : NaN;
  const base = Number.isFinite(server) ? server : createdAt ? Date.parse(createdAt) : NaN;
  const deadline = Number.isFinite(exp) ? exp : Number.isFinite(base) ? base + PIX_WINDOW_MINUTES * 60_000 : NaN;
  return Number.isFinite(deadline) ? { deadline, offset } : null;
}

