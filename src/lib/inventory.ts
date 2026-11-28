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
  { label: 'Exclusiva', re: /(exclusiv)/, color: '#E0A458' },
  { label: 'Ultra', re: /(ultra)/, color: '#D9C36A' },
  { label: 'Premium', re: /(premium)/, color: '#C77DBA' },
  { label: 'Deluxe', re: /(deluxe)/, color: '#4FB3A2' },
  { label: 'Select', re: /(select)/, color: '#6F9FD8' },
  { label: 'Passe de batalha', re: /(battle ?pass|passe)/, color: '#9AA3AF' },
];

const FORTNITE_CLASSES: ClassRule[] = [
  { label: 'Frozen', re: /(frozen|congelad)/, color: '#7FB7D6' },
  { label: 'Icon', re: /(icon)/, color: '#5FB6C4' },
  { label: 'Série', re: /(series|serie|marvel|\bdc\b|star ?wars|gaming ?legends|shadow|slurp|lava|dark|anime)/, color: '#B08BE0' },
  { label: 'Mítico', re: /(mythic|mitic)/, color: '#D9B65A' },
  { label: 'Lendário', re: /(legend|lendar)/, color: '#D99357' },
  { label: 'Épico', re: /(epic|epico)/, color: '#B07CD8' },
  { label: 'Raro', re: /(rare|raro|rara)/, color: '#6F9FD8' },
  { label: 'Incomum', re: /(uncommon|incomum)/, color: '#7BB672' },
  { label: 'Comum', re: /(common|comum)/, color: '#9AA3AF' },
];

/** Filtros que aparecem sempre (mesmo com 0), na ordem do layout. */
const BASE_PILLS: Partial<Record<GameSlug, string[]>> = {
  valorant: ['Exclusiva', 'Premium', 'Deluxe', 'Select'],
  fortnite: ['Frozen', 'Icon', 'Série', 'Lendário', 'Épico', 'Raro', 'Incomum'],
};

const RULES: Partial<Record<GameSlug, ClassRule[]>> = { valorant: VALORANT_CLASSES, fortnite: FORTNITE_CLASSES };

export const OTHER_CLASS = 'Outras';
const NEUTRAL = '#71717A';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Classe/raridade do item já traduzida ("Exclusiva", "Lendário"...). */
export function itemClass(item: InventoryItem, game: GameSlug): string {
  const rules = RULES[game];
  // No Fortnite a série (Icon, Frozen, Marvel...) tem prioridade sobre a raridade.
  const sources = game === 'fortnite' ? [item.series, item.rarity] : [item.rarity, item.series];
  if (rules) {
    for (const src of sources) {
      if (!src) continue;
      const t = flat(src);
      const hit = rules.find((r) => r.re.test(t));
      if (hit) return hit.label;
    }
  }
  const raw = sources.find((x): x is string => Boolean(x && x.trim()));
  return raw ? cap(raw.trim()) : OTHER_CLASS;
}

export function classColor(label: string, game: GameSlug): string {
  return RULES[game]?.find((r) => r.label === label)?.color ?? NEUTRAL;
}

/** Ordem de exibição das classes: as conhecidas primeiro, depois as demais (por quantidade). */
export function orderClasses(labels: Map<string, number>, game: GameSlug): string[] {
  const known = (RULES[game] ?? []).map((r) => r.label);
  const base = BASE_PILLS[game] ?? [];
  const present = [...labels.keys()];
  const head = known.filter((l) => base.includes(l) || present.includes(l));
  const tail = present
    .filter((l) => !known.includes(l))
    .sort((a, b) => (a === OTHER_CLASS ? 1 : b === OTHER_CLASS ? -1 : (labels.get(b) ?? 0) - (labels.get(a) ?? 0)));
  return [...head, ...tail];
}

/** Pílulas de filtro: base do jogo + classes presentes, cada uma com contador. */
export function classPills(items: InventoryItem[], game: GameSlug): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const it of items) {
    const c = itemClass(it, game);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  for (const b of BASE_PILLS[game] ?? []) if (!counts.has(b)) counts.set(b, 0);
  return orderClasses(counts, game).map((label) => ({ label, count: counts.get(label) ?? 0 }));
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
  [/(emote|dance|danca)/, 'Emotes'],
  [/(backpack|backbling|mochila)/, 'Mochilas'],
  [/(glider|planador)/, 'Planadores'],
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
