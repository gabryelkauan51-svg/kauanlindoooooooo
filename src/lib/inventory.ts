import { flat } from './valorant';
import { getPreviewImages, toInventoryItem, type InventoryItem } from './account';
import type { Account, GameSlug } from '../types';

/* ------------------------------------------------------------------ */
/* Classe/raridade normalizada por jogo                                */
/* ------------------------------------------------------------------ */

interface ClassRule {
  label: string;
  re: RegExp;
  /** Cor discreta usada só no marcador e no rótulo. */
  color: string;
}

const VALORANT_CLASSES: ClassRule[] = [
  { label: 'Ultra', re: /(ultra)/, color: '#F5C94A' },
  { label: 'Exclusiva', re: /(exclusiv)/, color: '#FF8A45' },
  { label: 'Premium', re: /(premium)/, color: '#D94B91' },
  { label: 'Deluxe', re: /(deluxe)/, color: '#00A88F' },
  { label: 'Select', re: /(select)/, color: '#4A9DE8' },
];

/**
 * Identificadores OFICIAIS dos content tiers do VALORANT (valorant-api.com/v1/contenttiers).
 * UUID e cor de destaque (highlightColor) identificam a raridade sem suposição.
 */
export const VALORANT_TIER_IDS: Record<string, string> = {
  '12683d76-48d7-84a3-4e09-6985794f0445': 'Select',
  '0cebb8be-46d7-c12a-d306-e9907bfc5a25': 'Deluxe',
  '60bca009-4182-7998-dee7-b8a2558dc369': 'Premium',
  'e046854e-406c-37f4-6607-19a9ba8426fc': 'Exclusiva',
  '411e4a55-4e59-7757-41f0-86a53f101bb5': 'Ultra',
};
const VALORANT_TIER_COLORS: Record<string, string> = {
  '5a9fe2': 'Select',
  '009587': 'Deluxe',
  'd1548d': 'Premium',
  'f5955b': 'Exclusiva',
  'fad663': 'Ultra',
};
const VALORANT_DEVNAMES: Record<string, string> = { select: 'Select', deluxe: 'Deluxe', premium: 'Premium', exclusive: 'Exclusiva', ultra: 'Ultra' };

/** Raridade oficial do VALORANT a partir de UUID, devName ou cor oficial. */
export function valorantTierFromRefs(refs: string[]): string | null {
  for (const r of refs) {
    const v = r.toLowerCase().trim();
    if (VALORANT_TIER_IDS[v]) return VALORANT_TIER_IDS[v];
    if (VALORANT_DEVNAMES[v]) return VALORANT_DEVNAMES[v];
    const hex = v.replace(/^#/, '');
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex) && VALORANT_TIER_COLORS[hex.slice(0, 6)]) return VALORANT_TIER_COLORS[hex.slice(0, 6)];
  }
  return null;
}

const FORTNITE_RARITIES: ClassRule[] = [
  { label: 'Mítico', re: /(mythic|mitic)/, color: '#E0B84E' },
  { label: 'Lendário', re: /(legend|lendar)/, color: '#E08A4E' },
  { label: 'Épico', re: /(epic|epico)/, color: '#A970DB' },
  { label: 'Raro', re: /(rare|raro|rara)/, color: '#4E9BE0' },
  { label: 'Incomum', re: /(uncommon|incomum)/, color: '#6DB26A' },
  { label: 'Comum', re: /(common|comum)/, color: '#9AA3AF' },
];

/** Cores das séries do Fortnite (as conhecidas; as demais recebem uma cor estável da paleta). */
const SERIES_COLORS: [RegExp, string][] = [
  [/star ?wars/, '#E3C342'],
  [/gaming ?legends/, '#7C6CF0'],
  [/\bdark\b/, '#D9579B'],
  [/slurp/, '#3E9BE6'],
  [/icon/, '#4FB3C4'],
  [/frozen/, '#86C2E0'],
  [/marvel/, '#D9534F'],
  [/\bdc\b/, '#4F7FD9'],
  [/shadow/, '#8A8F99'],
  [/lava/, '#E0703E'],
];
const PALETTE = ['#B08BE0', '#5FB6A4', '#D9A35A', '#6F9FD8', '#D97C9E', '#8FB35F'];

const RULES: Partial<Record<GameSlug, ClassRule[]>> = { valorant: VALORANT_CLASSES, fortnite: FORTNITE_RARITIES };

export const OTHER_CLASS = 'Outras';
const NEUTRAL = '#85858F';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Nome da série sem o sufixo "Series"/"Série" (ex.: "Star Wars Series" → "Star Wars"). */
function seriesName(raw: string): string | null {
  const t = raw.replace(/\s*(series|s[ée]rie)\s*$/i, '').trim();
  if (!t || /^(series|s[ée]rie)$/i.test(raw.trim())) return null;
  return t.replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface ItemClass {
  label: string;
  color: string;
  /** true quando a classe é uma série (Fortnite). */
  series: boolean;
}

/** Classe/raridade do item já traduzida ("Exclusiva", "Lendário", "Star Wars"...). */
export function classify(item: InventoryItem, game: GameSlug): ItemClass {
  if (game === 'fortnite') {
    // Série tem prioridade (Star Wars, Gaming Legends, Icon...). Pode vir em "series" ou na própria raridade.
    const seriesSrc = item.series ?? (item.rarity && /(series|s[ée]rie)/i.test(item.rarity) ? item.rarity : null);
    if (seriesSrc) {
      const name = seriesName(seriesSrc);
      if (name) {
        const t = flat(name);
        const color = SERIES_COLORS.find(([re]) => re.test(t))?.[1] ?? PALETTE[[...t].reduce((n, c) => n + c.charCodeAt(0), 0) % PALETTE.length];
        return { label: name, color, series: true };
      }
    }
  }
  if (game === 'valorant') {
    const official = valorantTierFromRefs(item.tierRefs ?? []);
    if (official) return { label: official, color: VALORANT_CLASSES.find((r) => r.label === official)!.color, series: false };
  }
  const rules = RULES[game];
  const src = [item.rarity, item.series].find((x): x is string => Boolean(x && x.trim()));
  if (rules && src) {
    const hit = rules.find((r) => r.re.test(flat(src)));
    if (hit) return { label: hit.label, color: hit.color, series: false };
  }
  // No VALORANT só existem as 5 raridades oficiais; o resto (ex.: passe de batalha, sem dado) vai para "Outras".
  if (game === 'valorant') return { label: OTHER_CLASS, color: NEUTRAL, series: false };
  return { label: src ? cap(src.trim()) : OTHER_CLASS, color: NEUTRAL, series: false };
}

export const itemClass = (item: InventoryItem, game: GameSlug) => classify(item, game).label;

/** Pílulas de filtro com as classes presentes, na ordem da referência (séries, depois raridades). */
export function classPills(items: InventoryItem[], game: GameSlug): (ItemClass & { count: number })[] {
  const map = new Map<string, ItemClass & { count: number }>();
  for (const it of items) {
    const c = classify(it, game);
    const cur = map.get(c.label);
    if (cur) cur.count++;
    else map.set(c.label, { ...c, count: 1 });
  }
  // VALORANT: os 6 filtros sempre aparecem, na ordem oficial (vazios ficam desabilitados).
  if (game === 'valorant') {
    for (const r of [...VALORANT_CLASSES.map((x) => ({ label: x.label, color: x.color })), { label: OTHER_CLASS, color: NEUTRAL }]) {
      if (!map.has(r.label)) map.set(r.label, { label: r.label, color: r.color, series: false, count: 0 });
    }
  }
  const known = [...(RULES[game] ?? []).map((r) => r.label), OTHER_CLASS];
  return [...map.values()].sort((a, b) => {
    if (a.series !== b.series) return a.series ? -1 : 1;
    const ia = known.indexOf(a.label);
    const ib = known.indexOf(b.label);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    if (a.label === OTHER_CLASS) return 1;
    if (b.label === OTHER_CLASS) return -1;
    return b.count - a.count;
  });
}

/* ------------------------------------------------------------------ */
/* Abas de categoria do inventário                                     */
/* ------------------------------------------------------------------ */

export interface CategoryTab {
  key: string;
  label: string;
  items: InventoryItem[];
}

const FORTNITE_CATEGORIES: [RegExp, string][] = [
  [/(outfit|skin|character|personag|traje)/, 'Skins'],
  [/(pickaxe|harvest|picareta)/, 'Picaretas'],
  [/(emote|dance|danca)/, 'Danças'],
  [/(backpack|backbling|mochila)/, 'Mochilas'],
  [/(glider|planador|asa)/, 'Asas-delta'],
  [/(wrap|envelop)/, 'Envelopamentos'],
  [/(contrail|rastro)/, 'Rastros'],
  [/(loading|tela)/, 'Telas de carregamento'],
];

function fortniteCategory(item: InventoryItem): string {
  const t = flat(`${item.category ?? ''}`);
  for (const [re, label] of FORTNITE_CATEGORIES) if (re.test(t)) return label;
  return item.category ? cap(item.category) : 'Skins';
}

/** Valorant: Skins, Agentes e Chaveiros. Fortnite: Skins, Picaretas, Emotes... Demais: pela categoria. */
export function categoryTabs(items: InventoryItem[], game: GameSlug): CategoryTab[] {
  if (game === 'valorant') {
    const tabs: CategoryTab[] = [
      { key: 'skins', label: 'Skins', items: [] },
      { key: 'agents', label: 'Agentes', items: [] },
      { key: 'keychains', label: 'Chaveiros', items: [] },
    ];
    for (const it of items) {
      const hay = flat(`${it.category ?? ''} ${it.extra ?? ''}`);
      if (/(agent|agente)/.test(hay)) tabs[1].items.push(it);
      else if (/(keychain|chaveiro|charm|buddy|pingente)/.test(hay)) tabs[2].items.push(it);
      else tabs[0].items.push(it);
    }
    // As 3 abas ficam sempre visíveis no Valorant (com 0 quando não houver itens).
    return tabs;
  }

  const groups = new Map<string, InventoryItem[]>();
  for (const it of items) {
    const label = game === 'fortnite' ? fortniteCategory(it) : it.category ?? 'Itens';
    groups.set(label, [...(groups.get(label) ?? []), it]);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] === 'Skins' ? -1 : b[0] === 'Skins' ? 1 : b[1].length - a[1].length))
    .map(([label, list]) => ({ key: label, label, items: list }));
}

/** Busca por texto no nome, na arma/agente e na raridade. */
export function matchesQuery(item: InventoryItem, q: string): boolean {
  if (!q) return true;
  return flat(`${item.name} ${item.extra ?? ''} ${item.rarity ?? ''} ${item.series ?? ''}`).includes(q);
}

/* ------------------------------------------------------------------ */
/* Galeria dos cards: itens REAIS da conta, priorizados                */
/* ------------------------------------------------------------------ */


export interface PreviewItem {
  url: string;
  color: string | null;
  label: string | null;
}

const PREVIEW_LISTS = [
  'weaponSkins', 'weapon_skins', 'weapons', 'skins', 'outfits', 'pickaxes', 'skinsPreview', 'skins_preview',
  'items', 'previewItems', 'preview_items', 'cosmetics', 'inventory',
];

const VALORANT_PRIORITY = ['Ultra', 'Exclusiva', 'Premium', 'Deluxe', 'Select', OTHER_CLASS];
const FORTNITE_PRIORITY = ['Mítico', 'Lendário', 'Épico', 'Raro', 'Incomum', 'Comum'];

/**
 * Até `max` itens com foto, apenas da própria conta.
 * VALORANT: facas primeiro, depois Ultra › Exclusiva › Premium › Deluxe › Select.
 * Fortnite: séries e raridades mais altas primeiro; skins antes de picaretas.
 */
export function cardPreview(acc: Account, game: GameSlug, max = 8): { items: PreviewItem[]; total: number } {
  const all: { url: string; cls: ItemClass | null; score: number; idx: number }[] = [];
  const seen = new Set<string>();
  let declaredTotal = 0;

  for (const key of PREVIEW_LISTS) {
    const list = (acc as Record<string, unknown>)[key];
    if (!Array.isArray(list) || list.length === 0) continue;
    declaredTotal = Math.max(declaredTotal, list.length);
    list.forEach((raw, idx) => {
      if (!raw) return;
      const item = toInventoryItem(raw as never);
      const url = item.image;
      if (!url || seen.has(url)) return;
      seen.add(url);
      const hasClass = Boolean(item.rarity || item.series || item.tierRefs.length);
      const cls = hasClass ? classify(item, game) : null;
      let score = 50;
      if (game === 'valorant') {
        score = item.isKnife ? 0 : 1 + (cls ? VALORANT_PRIORITY.indexOf(cls.label) : 5);
      } else if (game === 'fortnite') {
        const isPick = /(pickaxe|harvest|picareta)/i.test(item.category ?? '') || key === 'pickaxes';
        score = (cls?.series ? 0 : 1 + (cls ? Math.max(0, FORTNITE_PRIORITY.indexOf(cls.label)) : 6)) + (isPick ? 10 : 0);
      }
      all.push({ url, cls, score, idx });
    });
    if (all.length >= max * 3) break;
  }

  if (all.length === 0) {
    // Listas só com URLs (sem metadados): usa a ordem do fornecedor.
    const p = getPreviewImages(acc, max);
    return { items: p.urls.map((url) => ({ url, color: null, label: null })), total: p.total };
  }

  all.sort((a, b) => a.score - b.score || a.idx - b.idx);
  return {
    items: all.slice(0, max).map((x) => ({ url: x.url, color: x.cls?.color ?? null, label: x.cls?.label ?? null })),
    total: Math.max(declaredTotal, all.length),
  };
}
