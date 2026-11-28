import type { Account, RegionKey, TierKey, ValorantFilters } from '../types';
import { isInternalKey } from './account';

export const TIERS: { key: TierKey; label: string; color: string; match: RegExp }[] = [
  { key: 'unranked', label: 'Sem elo', color: '#71717A', match: /unranked|sem elo|unrated/ },
  { key: 'iron', label: 'Ferro', color: '#807670', match: /iron|ferro/ },
  { key: 'bronze', label: 'Bronze', color: '#B7794D', match: /bronze/ },
  { key: 'silver', label: 'Prata', color: '#B8C2CD', match: /silver|prata/ },
  { key: 'gold', label: 'Ouro', color: '#E4B752', match: /gold|ouro/ },
  { key: 'platinum', label: 'Platina', color: '#65CCB4', match: /platinum|platina/ },
  { key: 'diamond', label: 'Diamante', color: '#AD94EC', match: /diamond|diamante/ },
  { key: 'ascendant', label: 'Ascendente', color: '#4DB784', match: /ascendant|ascendente/ },
  { key: 'immortal', label: 'Imortal', color: '#E65E82', match: /immortal|imortal/ },
  { key: 'radiant', label: 'Radiante', color: '#F8EDB1', match: /radiant|radiante/ },
];

export const REGIONS: { key: RegionKey; label: string; match: RegExp }[] = [
  { key: 'br', label: 'Brasil', match: /^(br\d*|brasil|brazil)$/ },
  { key: 'latam', label: 'LATAM', match: /^(latam|la[ns]?\d*|america latina)$/ },
  { key: 'na', label: 'América do Norte', match: /^(na\d*|us|north america|america do norte)$/ },
  { key: 'eu', label: 'Europa', match: /^(eu|euw|eune|eur|europe|europa)\d*$/ },
  { key: 'ap', label: 'Ásia-Pacífico', match: /^(ap|apac|asia|asia pacifico|asia-pacific)$/ },
  { key: 'kr', label: 'Coreia', match: /^(kr\d*|korea|coreia)$/ },
];

export const INACTIVE_OPTIONS: { value: ValorantFilters['inactive']; label: string }[] = [
  { value: '', label: 'Qualquer' },
  { value: '30', label: '+30 dias' },
  { value: '90', label: '+90 dias' },
  { value: '180', label: '+6 meses' },
  { value: '365', label: '+1 ano' },
];

export function flat(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function findValue(account: Account, pattern: RegExp, skip?: RegExp): unknown {
  for (const [key, value] of Object.entries(account)) {
    if (isInternalKey(key) || value == null || value === '') continue;
    const normalized = flat(key).replace(/[^a-z0-9]/g, '');
    if (pattern.test(normalized) && !skip?.test(normalized)) return value;
  }
  return null;
}

export function toBool(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 0) return value === 1;
  if (typeof value !== 'string') return null;
  const normalized = flat(value.trim());
  if (/^(true|yes|sim|1|enabled|active|ativo|linked|vinculado)$/.test(normalized)) return true;
  if (/^(false|no|nao|0|none|disabled|inactive|inativo|unlinked|sem)$/.test(normalized)) return false;
  return null;
}

export function tierOf(account: Account): TierKey | null {
  const rank = findValue(account, /(rank|elo|tier|division)/, /(peak|highest|previous|last|skin|leaderboard)/);
  return typeof rank === 'string' ? TIERS.find((tier) => tier.match.test(flat(rank)))?.key ?? null : null;
}

export function regionOf(account: Account): { key: RegionKey | null; label: string | null } {
  const value = findValue(account, /(region|regiao|server|shard|country|pais)/);
  if (typeof value !== 'string' || !value.trim()) return { key: null, label: null };
  const label = value.trim();
  const region = REGIONS.find((entry) => entry.match.test(flat(label)));
  return { key: region?.key ?? null, label: region?.label ?? label };
}

export function phoneOf(account: Account): boolean | null {
  return toBool(findValue(account, /(phone|telefone|celular)/, /(change|number|verify)/));
}

export function twoFactorOf(account: Account): boolean | null {
  return toBool(findValue(account, /(2fa|twofactor|mfa|doisfatores)/));
}

export function emailOf(account: Account): 'og' | 'included' | 'none' | null {
  const original = toBool(findValue(account, /(ogemail|emailog|originalemail|emailoriginal)/));
  if (original === true) return 'og';

  const value = findValue(account, /(emailtype|tipoemail|emailincluded|emailaccess|hasemail|withemail|^email$)/);
  if (typeof value === 'string') {
    const normalized = flat(value.trim());
    if (/\b(og|original)\b/.test(normalized)) return 'og';
    if (/^(none|sem(?: e-?mail)?|no e-?mail|without)$/.test(normalized)) return 'none';
    if (/^(included|incluso|with)$/.test(normalized)) return 'included';
  }
  const included = toBool(value);
  return included === null ? null : included ? 'included' : 'none';
}

export function lastActivityOf(account: Account): Date | null {
  const value = findValue(account, /(lastactivity|lastlogin|lastseen|lastactive|lastplayed|ultimoacesso|ultimaatividade)/);
  const date = typeof value === 'number'
    ? new Date(value < 1e12 ? value * 1000 : value)
    : typeof value === 'string' ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

const DAY_MS = 86_400_000;

export function inactiveDays(account: Account): number | null {
  const lastActivity = lastActivityOf(account);
  return lastActivity ? Math.max(0, Math.floor((Date.now() - lastActivity.getTime()) / DAY_MS)) : null;
}

export function relativeTimePt(date: Date): string {
  const days = Math.round((date.getTime() - Date.now()) / DAY_MS);
  return new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' }).format(days, 'day');
}

export function discountOf(account: Account): number | null {
  const value = findValue(account, /^(discount|discountpercent(?:age)?|discountpct|desconto)$/);
  const discount = typeof value === 'string' ? Number(value.replace('%', '').replace(',', '.')) : value;
  return typeof discount === 'number' && Number.isFinite(discount) && discount > 0 && discount <= 100 ? discount : null;
}

function minLevelOf(account: Account): number | null {
  const value = findValue(account, /(level|lvl|nivel)/);
  const level = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof level === 'number' && Number.isFinite(level) ? level : null;
}

export function isValorantFilterActive(filters: ValorantFilters): boolean {
  return filters.tier !== 'all' || filters.region !== 'all' || filters.phone !== 'all'
    || filters.email !== 'all' || filters.minLevel.trim() !== '' || filters.inactive !== '';
}

export function applyValorantFilters(accounts: Account[], filters: ValorantFilters) {
  const unavailable: string[] = [];
  let list = accounts;

  function apply<Value>(label: string, read: (account: Account) => Value | null, matches: (value: Value) => boolean) {
    const values = accounts.map(read);
    if (!values.some((value) => value !== null)) {
      if (accounts.length) unavailable.push(label);
      return;
    }
    const matching = new Set(accounts.filter((_, index) => {
      const value = values[index];
      return value !== null && matches(value);
    }));
    list = list.filter((account) => matching.has(account));
  }

  if (filters.tier !== 'all') apply('elo', tierOf, (value) => value === filters.tier);
  if (filters.region !== 'all') apply('região', (account) => regionOf(account).key, (value) => value === filters.region);
  if (filters.phone !== 'all') apply('telefone', phoneOf, (value) => value === (filters.phone === 'with'));
  if (filters.email !== 'all') apply('tipo de e-mail', emailOf, (value) => value === filters.email);
  const minLevel = Number(filters.minLevel);
  if (Number.isFinite(minLevel) && minLevel > 0) apply('nível', minLevelOf, (value) => value >= minLevel);
  if (filters.inactive !== '') apply('inatividade', inactiveDays, (value) => value >= Number(filters.inactive));

  return { list, unavailable };
}
