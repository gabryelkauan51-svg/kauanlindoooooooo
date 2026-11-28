import { flat } from './valorant';
import type { InventoryItem } from './account';
import type { GameSlug } from '../types';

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
  { label: 'Ultra', re: /(ultra)/, color: '#E8C35A' },
  { label: 'Exclusiva', re: /(exclusiv)/, color: '#E8955A' },
  { label: 'Premium', re: /(premium)/, color: '#D9649E' },
  { label: 'Deluxe', re: /(deluxe)/, color: '#2FA592' },
  { label: 'Select', re: /(select)/, color: '#5B9BE0' },
  { label: 'Passe de batalha', re: /(battle ?pass|passe)/, color: '#9AA3AF' },
];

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
const NEUTRAL = '#71717A';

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
  const rules = RULES[game];
  const src = [item.rarity, item.series].find((x): x is string => Boolean(x && x.trim()));
  if (rules && src) {
    const hit = rules.find((r) => r.re.test(flat(src)));
    if (hit) return { label: hit.label, color: hit.color, series: false };
  }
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
  const known = (RULES[game] ?? []).map((r) => r.label);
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
