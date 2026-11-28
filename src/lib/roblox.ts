import { isInternalKey, safeImageUrl } from './account';
import { flat } from './valorant';
import type { Account, Skin } from '../types';

/* ------------------------------------------------------------------ */
/* Links externos para conferir a conta (só com ID numérico válido)    */
/* ------------------------------------------------------------------ */

const ID_KEYS = /^(robloxuserid|robloxid|userid|robloxuser|uid|playerid|accountuserid)$/;

/** ID público do usuário Roblox, lido de campos de ID ou de um link de perfil. */
export function robloxUserId(acc: Account | null | undefined): string | null {
  if (!acc) return null;
  for (const [k, v] of Object.entries(acc)) {
    if (isInternalKey(k)) continue;
    const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ID_KEYS.test(nk) && (typeof v === 'number' || typeof v === 'string') && /^\d{3,15}$/.test(String(v).trim())) {
      return String(v).trim();
    }
  }
  for (const v of Object.values(acc)) {
    if (typeof v !== 'string') continue;
    const m = v.match(/roblox\.com\/users\/(\d{3,15})/i) ?? v.match(/rolimons\.com\/player\/(\d{3,15})/i);
    if (m) return m[1];
  }
  return null;
}

export function robloxLinks(id: string | null) {
  return {
    profile: id ? `https://www.roblox.com/users/${id}/profile` : null,
    rolimons: id ? `https://www.rolimons.com/player/${id}` : null,
    inventory: id ? `https://www.roblox.com/users/${id}/inventory` : null,
  };
}

/** Imagem/render do avatar da conta. */
export function robloxAvatar(acc: Account): string | null {
  for (const k of ['avatar', 'avatarUrl', 'avatar_url', 'avatarImage', 'avatar_image', 'avatarRender', 'render', 'fullBody', 'headshot', 'image', 'imageUrl', 'image_url', 'thumbnail']) {
    const u = safeImageUrl((acc as Record<string, unknown>)[k]);
    if (u) return u;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Onde a conta investiu: gastos por jogo e compras                    */
/* ------------------------------------------------------------------ */

export interface RobloxGameSpend {
  name: string;
  robux: number | null;
  image: string | null;
}

export interface RobloxPurchase {
  name: string;
  game: string;
  robux: number | null;
  image: string | null;
}

type Rec = Record<string, unknown>;

const str = (o: Rec, keys: string[]): string | null => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
};

const num = (o: Rec, keys: string[]): number | null => {
  for (const k of keys) {
    const v = o[k];
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/\./g, '').replace(',', '.')) : NaN;
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
};

const img = (o: Rec): string | null => {
  for (const k of ['icon', 'iconUrl', 'icon_url', 'thumbnail', 'thumbnailUrl', 'thumb', 'image', 'imageUrl', 'image_url', 'gameIcon', 'game_icon']) {
    const u = safeImageUrl(o[k]);
    if (u) return u;
  }
  return null;
};

const ROBUX_KEYS = ['robux', 'robuxSpent', 'robux_spent', 'spent', 'total', 'totalSpent', 'total_spent', 'amount', 'price', 'value', 'gasto'];
const GAME_NAME_KEYS = ['game', 'gameName', 'game_name', 'universe', 'universeName', 'experience', 'experienceName', 'place', 'placeName'];
const NAME_KEYS = ['name', 'title', 'displayName', 'display_name', 'item', 'itemName', 'item_name', 'pass', 'passName'];

/** Procura listas pelo nome do campo (aceita objetos aninhados de 1 nível). */
function findLists(acc: Account, re: RegExp): Rec[][] {
  const out: Rec[][] = [];
  const visit = (o: Rec, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      if (isInternalKey(k)) continue;
      const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (Array.isArray(v) && re.test(nk)) {
        const objs = v.filter((x): x is Rec => Boolean(x) && typeof x === 'object' && !Array.isArray(x));
        if (objs.length) out.push(objs);
      } else if (v && typeof v === 'object' && !Array.isArray(v) && depth < 1) {
        visit(v as Rec, depth + 1);
      }
    }
  };
  visit(acc as Rec, 0);
  return out;
}

/** Mapa nome → gasto a partir de um objeto { "Blox Fruits": 1200, ... }. */
function findSpendMap(acc: Account): RobloxGameSpend[] {
  for (const [k, v] of Object.entries(acc)) {
    const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!/(spentbygame|gamespend|spendbygame|gastosporjogo|robuxbygame)/.test(nk)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const list = Object.entries(v as Rec)
        .map(([name, val]) => ({ name, robux: typeof val === 'number' ? val : Number(val), image: null }))
        .filter((g) => g.name.trim() && Number.isFinite(g.robux));
      if (list.length) return list as RobloxGameSpend[];
    }
  }
  return [];
}

export function robloxInvestments(acc: Account, skins: Skin[] = []): { games: RobloxGameSpend[]; purchases: RobloxPurchase[] } {
  // Compras (passes, produtos e itens) — da conta ou da lista de itens dos detalhes.
  const purchaseLists = findLists(acc, /(purchase|gamepass|passes|devproduct|compras|transactions|bought)/);
  const fromSkins = (Array.isArray(skins) ? skins : []).filter((s): s is Rec => Boolean(s) && typeof s === 'object' && !Array.isArray(s));
  const purchases: RobloxPurchase[] = [];
  for (const row of [...purchaseLists.flat(), ...fromSkins.filter((s) => str(s, GAME_NAME_KEYS))]) {
    const name = str(row, NAME_KEYS);
    const game = str(row, GAME_NAME_KEYS);
    if (!name || !game) continue;
    purchases.push({ name, game, robux: num(row, ROBUX_KEYS), image: img(row) });
  }

  // Gastos por jogo: lista explícita; senão, soma das compras por jogo.
  let games: RobloxGameSpend[] = findSpendMap(acc);
  if (!games.length) {
    for (const list of findLists(acc, /(gamesspent|spentgames|gamespending|spending|gastos|experiences|investments|games)/)) {
      for (const row of list) {
        const name = str(row, [...GAME_NAME_KEYS, ...NAME_KEYS]);
        const robux = num(row, ROBUX_KEYS);
        if (name && robux !== null) games.push({ name, robux, image: img(row) });
      }
      if (games.length) break;
    }
  }
  if (!games.length && purchases.length) {
    const byGame = new Map<string, RobloxGameSpend>();
    for (const p of purchases) {
      const g = byGame.get(p.game) ?? { name: p.game, robux: 0, image: null };
      g.robux = (g.robux ?? 0) + (p.robux ?? 0);
      byGame.set(p.game, g);
    }
    games = [...byGame.values()];
  }

  // Thumbnail do jogo: usa a de qualquer compra do mesmo jogo, se o jogo não tiver.
  for (const g of games) {
    if (!g.image) g.image = purchases.find((p) => flat(p.game) === flat(g.name) && p.image)?.image ?? null;
  }

  games.sort((a, b) => (b.robux ?? 0) - (a.robux ?? 0));
  return { games, purchases };
}

export const formatRobux = (n: number | null) =>
  typeof n === 'number' && Number.isFinite(n) ? `${Math.round(n).toLocaleString('pt-BR')} Robux` : '—';
