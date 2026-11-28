import { useEffect, useState } from 'react';
import type { GameSlug } from '../types';

/**
 * Rotas por hash (funcionam no Netlify sem regras de redirect e preservam o estado ao atualizar):
 *   #/                         categorias
 *   #/jogo/:game?q=&ordem=&preco=   catálogo do jogo
 *   #/jogo/:game/conta/:id     detalhes da conta
 *   #/checkout/:game/:id       checkout
 *   #/minha-conta/:tab         área do cliente (compras, carteira, favoritos, cupons, perfil)
 *   #/pedido/:id               pedido
 *   #/ranking | #/termos | #/admin
 */
export type AccountTab = 'orders' | 'wallet' | 'favorites' | 'coupons' | 'profile';

export type Route =
  | { name: 'home' }
  | { name: 'game'; game: GameSlug; query: URLSearchParams }
  | { name: 'listing'; game: GameSlug; id: string }
  | { name: 'checkout'; game: GameSlug; id: string }
  | { name: 'account'; tab: AccountTab }
  | { name: 'order'; id: string }
  | { name: 'ranking' }
  | { name: 'terms' }
  | { name: 'admin' };

const GAMES = new Set<string>([
  'valorant', 'fortnite', 'steam', 'roblox', 'league-of-legends', 'clash-royale',
  'genshin-impact', 'brawl-stars', 'rocket-league', 'epic-games', 'ea', 'ubisoft',
]);
const TABS: Record<string, AccountTab> = {
  compras: 'orders', carteira: 'wallet', favoritos: 'favorites', cupons: 'coupons', perfil: 'profile',
};
const TAB_SLUG: Record<AccountTab, string> = { orders: 'compras', wallet: 'carteira', favorites: 'favoritos', coupons: 'cupons', profile: 'perfil' };

const safeId = (s: string | undefined) => (s && /^[\w.-]{1,128}$/.test(decodeURIComponent(s)) ? decodeURIComponent(s) : null);

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '');
  const [path, qs = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const [a, b, c, d] = parts;

  if (a === 'jogo' && b && GAMES.has(b)) {
    if (c === 'conta' && safeId(d)) return { name: 'listing', game: b as GameSlug, id: safeId(d)! };
    return { name: 'game', game: b as GameSlug, query: new URLSearchParams(qs) };
  }
  if (a === 'checkout' && b && GAMES.has(b) && safeId(c)) return { name: 'checkout', game: b as GameSlug, id: safeId(c)! };
  if (a === 'minha-conta') return { name: 'account', tab: TABS[b ?? ''] ?? 'orders' };
  if (a === 'pedido' && b && /^[0-9a-f-]{36}$/i.test(b)) return { name: 'order', id: b };
  if (a === 'ranking') return { name: 'ranking' };
  if (a === 'termos') return { name: 'terms' };
  if (a === 'admin') return { name: 'admin' };
  return { name: 'home' };
}

export function hrefOf(r: Route): string {
  switch (r.name) {
    case 'home': return '#/';
    case 'game': {
      const qs = r.query.toString();
      return `#/jogo/${r.game}${qs ? `?${qs}` : ''}`;
    }
    case 'listing': return `#/jogo/${r.game}/conta/${encodeURIComponent(r.id)}`;
    case 'checkout': return `#/checkout/${r.game}/${encodeURIComponent(r.id)}`;
    case 'account': return `#/minha-conta/${TAB_SLUG[r.tab]}`;
    case 'order': return `#/pedido/${r.id}`;
    case 'ranking': return '#/ranking';
    case 'terms': return '#/termos';
    case 'admin': return '#/admin';
  }
}

/** Navega. `replace` não cria entrada no histórico (ex.: mudar a ordenação). */
export function navigate(r: Route | string, opts: { replace?: boolean; keepScroll?: boolean } = {}) {
  const href = typeof r === 'string' ? r : hrefOf(r);
  if (window.location.hash === href) return;
  if (opts.replace) {
    try {
      window.history.replaceState(window.history.state, '', href);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch {
      window.location.replace(href);
    }
  } else {
    window.location.hash = href.slice(1);
  }
  if (!opts.keepScroll) window.scrollTo({ top: 0 });
}

/** Quantas navegações aconteceram dentro do site (para "Voltar" não sair da loja). */
let internalNavs = 0;
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { internalNavs += 1; });
export const canGoBack = () => internalNavs > 0 && window.history.length > 1;

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  return route;
}
