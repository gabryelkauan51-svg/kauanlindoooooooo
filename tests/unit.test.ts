/**
 * Testes das regras puras do front (sem rede, sem Supabase).
 * Rodar: npm run test:unit   (empacota com esbuild e executa com node:test)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sortAccounts, priceOf } from '../src/lib/catalog';
import { applyAdvanced, filtersFor, rangeErrors, countActive } from '../src/lib/filters';
import { parseHash, hrefOf } from '../src/lib/router';
import { maskWhatsapp, whatsappOk, pixDeadline } from '../src/lib/checkout';
import { couponTone } from '../src/lib/coupons';
import { displayStatus, needsLateCheck } from '../src/lib/orders';
import { valorantRank, lolTier } from '../src/lib/ranks';
import type { Account, CheckoutResponse, DbOrder } from '../src/types';

const acc = (id: string, price: unknown, extra: Record<string, unknown> = {}) => ({ id, price, ...extra }) as unknown as Account;

test('ordenação por preço converte texto em número e ordena a lista toda', () => {
  const list = [acc('a', 'R$ 250,58'), acc('b', 6.32), acc('c', '59,47'), acc('d', null)];
  assert.deepEqual(sortAccounts(list, 'price_asc').map((a) => a.id), ['b', 'c', 'a', 'd']);
  assert.deepEqual(sortAccounts(list, 'price_desc').map((a) => a.id).slice(0, 3), ['a', 'c', 'b']);
  assert.equal(priceOf(acc('x', 'R$ 1.234,56')), 1234.56);
});

test('filtros do Roblox: Robux por faixa e campo ausente não filtra (avisa)', () => {
  const defs = filtersFor('roblox');
  const list = [acc('1', 10, { robux: 500 }), acc('2', 20, { robux: 5000 }), acc('3', 30, { robux: 12000 })];
  const r = applyAdvanced(list, defs, { 'robux:min': '1000', 'robux:max': '10000' });
  assert.deepEqual(r.list.map((a) => a.id), ['2']);
  const miss = applyAdvanced(list, defs, { 'rap:min': '100' });
  assert.equal(miss.list.length, 3);
  assert.ok(miss.unavailable.includes('rap'));
});

test('mínimo maior que máximo é rejeitado e não filtra', () => {
  const defs = filtersFor('roblox');
  assert.ok(rangeErrors(defs, { 'robux:min': '9000', 'robux:max': '100' }).robux);
  const list = [acc('1', 1, { robux: 500 })];
  assert.equal(applyAdvanced(list, defs, { 'robux:min': '9000', 'robux:max': '100' }).list.length, 1);
  assert.equal(countActive({ 'robux:min': '1', 'robux:max': '2', voice: 'yes', x: '' }), 2);
});

test('Brawl Stars: troféus não confunde com recorde; brawler específico', () => {
  const defs = filtersFor('brawl-stars');
  const list = [
    acc('1', 1, { trophies: 20000, highestTrophies: 30000, brawlers: ['Shelly', 'Leon'] }),
    acc('2', 1, { trophies: 26000, highestTrophies: 26000, brawlers: ['Colt'] }),
  ];
  assert.deepEqual(applyAdvanced(list, defs, { trophies: '25000' }).list.map((a) => a.id), ['2']);
  assert.deepEqual(applyAdvanced(list, defs, { record: '28000' }).list.map((a) => a.id), ['1']);
  assert.deepEqual(applyAdvanced(list, defs, { brawlerName: 'leon' }).list.map((a) => a.id), ['1']);
});

test('LoL: filtro de elo pela grade', () => {
  const defs = filtersFor('league-of-legends');
  const list = [acc('1', 1, { rank: 'Diamante II' }), acc('2', 1, { rank: 'Grão-Mestre' }), acc('3', 1, { rank: 'Mestre' })];
  assert.deepEqual(applyAdvanced(list, defs, { elo: 'master' }).list.map((a) => a.id), ['3']);
  assert.deepEqual(applyAdvanced(list, defs, { elo: 'grandmaster' }).list.map((a) => a.id), ['2']);
  assert.equal(lolTier('Grão-Mestre')?.key, 'grandmaster');
  assert.ok(valorantRank('Imortal 2')?.icon?.includes('/24/') || valorantRank('Imortal 2')?.icon?.includes('/25/'));
});

test('rotas por hash ida e volta, e IDs inválidos são recusados', () => {
  const r = parseHash('#/jogo/valorant?q=vandal&ordem=price_desc');
  assert.equal(r.name, 'game');
  assert.equal(hrefOf({ name: 'listing', game: 'roblox', id: 'abc-1' }), '#/jogo/roblox/conta/abc-1');
  assert.deepEqual(parseHash('#/jogo/roblox/conta/abc-1'), { name: 'listing', game: 'roblox', id: 'abc-1' });
  assert.equal(parseHash('#/jogo/roblox/conta/<script>').name, 'game');
  assert.equal(parseHash('#/jogo/naoexiste').name, 'home');
  assert.deepEqual(parseHash('#/minha-conta/cupons'), { name: 'account', tab: 'coupons' });
  assert.equal(parseHash('#/pedido/nao-uuid').name, 'home');
});

test('máscara de WhatsApp', () => {
  assert.equal(maskWhatsapp('11987654321'), '(11) 98765-4321');
  assert.equal(maskWhatsapp('1134567890'), '(11) 3456-7890');
  assert.equal(maskWhatsapp('abc'), '');
  assert.ok(whatsappOk(''));
  assert.ok(!whatsappOk('(11) 9876'));
});

test('prazo do Pix: resposta nova usa a hora do servidor; Pix retomado não reinicia o relógio', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const base = { orderId: '1', externalRef: 'r', accountId: 'a', game: 'valorant', displayPrice: 1, chargedAmount: 1, qrCodeImage: null, copyPaste: 'x', expiresAt: null } as CheckoutResponse;
  const fresh = pixDeadline({ ...base, serverTime: '2026-11-28T12:00:30Z' }, null, now)!;
  assert.equal(fresh.offset, 30_000);
  assert.equal(fresh.deadline, Date.parse('2026-11-28T12:10:30Z'));
  const old = pixDeadline({ ...base, serverTime: '2026-11-28T11:55:00Z' }, null, now)!;
  assert.equal(old.offset, 0);
  assert.equal(Math.round((old.deadline - now) / 60000), 5);
  const exp = pixDeadline({ ...base, expiresAt: '2026-11-28T12:03:00Z', serverTime: '2026-11-28T12:00:00Z' }, null, now)!;
  assert.equal(exp.deadline, Date.parse('2026-11-28T12:03:00Z'));
});

test('status do pedido e conferência de pagamento atrasado', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const o = (min: number, status: DbOrder['status'] = 'pending') => ({ status, created_at: new Date(now - min * 60000).toISOString(), checkout: { externalRef: 'r', expiresAt: null } as CheckoutResponse });
  assert.equal(displayStatus(o(3), now), 'pending');
  assert.equal(displayStatus(o(11), now), 'expired');
  assert.ok(needsLateCheck(o(11), now), 'expirado na tela mas ainda pendente no banco: continua conferindo');
  assert.ok(!needsLateCheck(o(60 * 7), now));
  assert.equal(displayStatus(o(11, 'paid'), now), 'paid');
});

test('cores dos cupons por faixa', () => {
  const c = (p: number) => couponTone(p).color;
  assert.equal(c(5), '#B9BEC8');
  assert.equal(c(6), '#4A9DE8');
  assert.equal(c(10), '#4A9DE8');
  assert.equal(c(20), '#70DBC1');
  assert.equal(c(30), '#8965E8');
  assert.equal(c(49), '#FF8A45');
  assert.equal(c(50), '#EAB62F');
  assert.equal(couponTone(15, '#B98150').color, '#B98150');
});
