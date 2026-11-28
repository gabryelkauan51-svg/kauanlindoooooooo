import { findValue, flat, toBool, emailOf, inactiveDays, regionOf, tierOf } from './valorant';
import { searchableText } from './account';
import { priceOf } from './catalog';
import { LOL_TIERS, lolTier } from './ranks';
import type { Account, GameSlug } from '../types';

/* ------------------------------------------------------------------ */
/* Camada de adaptação dos filtros                                     */
/*                                                                      */
/* Cada filtro lê APENAS campos reais que a API do fornecedor devolve   */
/* (nomes variam, por isso a busca por padrão de nome de campo).        */
/* Se nenhuma conta carregada tiver o campo, o filtro NÃO é aplicado    */
/* e a barra avisa ("Esta lista não traz o dado de ...").              */
/* A função `catalog` só repassa preço e ordenação ao fornecedor; os    */
/* demais filtros valem para as contas carregadas (até 480 por lote).  */
/* ------------------------------------------------------------------ */

export type FilterKind =
  | 'range' | 'min' | 'select' | 'tri' | 'text' | 'toggle' | 'date'
  /** Atalhos que preenchem outros filtros (ex.: faixas de Robux). Não filtram sozinhos. */
  | 'presets'
  /** Grade de emblemas (elo do LoL). Funciona como select. */
  | 'elo'
  /** Texto informativo (ex.: limitação do TFT). */
  | 'note';

export type FilterGroup = string;

export interface FilterOption {
  value: string;
  label: string;
  icon?: string;
  color?: string;
}

export interface Preset {
  label: string;
  values: Record<string, string>;
}

export interface FilterDef {
  id: string;
  label: string;
  kind: FilterKind;
  group: FilterGroup;
  /** Valor lido da conta (null = a lista não traz esse dado). */
  get: (a: Account) => number | boolean | string | null;
  placeholder?: string;
  options?: FilterOption[];
  /** Opções montadas a partir das contas carregadas (ex.: brawlers presentes na lista). */
  optionsFrom?: (list: Account[]) => FilterOption[];
  /** select que compara o texto da conta em vez de um valor exato. */
  matchText?: boolean;
  /** Diz se a conta traz o dado usado pelo filtro (para avisar quando não dá para aplicar). */
  has?: (a: Account) => boolean;
  /** Rótulos do seletor Todos / Sim / Não. */
  triLabels?: [string, string];
  /** Rótulo do "Todos" do seletor (ex.: "Tanto faz"). */
  anyLabel?: string;
  presets?: Preset[];
  /** select de faixa: valor "min-max" (max vazio = sem teto). */
  rangeSelect?: boolean;
}

export interface GroupLayout {
  group: FilterGroup;
  title: string;
  icon: string;
  /** Só aparece em "Mais filtros". */
  advanced?: boolean;
}

/* ------------------------------ Leitores de campo ------------------------------ */

const num = (re: RegExp, skip?: RegExp) => (a: Account): number | null => {
  const v = findValue(a, re, skip);
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim())) return Number(v.replace(',', '.'));
  if (Array.isArray(v)) return v.length;
  return null;
};
const bool = (re: RegExp, skip?: RegExp) => (a: Account) => toBool(findValue(a, re, skip));
const txt = (re: RegExp) => (a: Account): string | null => {
  const v = findValue(a, re);
  if (typeof v === 'string') return flat(v);
  if (Array.isArray(v)) return flat(v.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? String((x as Record<string, unknown>).name ?? '') : '')).join(' '));
  return null;
};

/** Data de criação (timestamp). */
function createdTime(a: Account): number | null {
  const d = findValue(a, /(accountcreated|createdat|created|registered|registro|criad|creationdate|joindate|joined)/);
  if (typeof d === 'number') return d < 1e12 ? d * 1000 : d;
  const t = typeof d === 'string' ? new Date(d).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
}
/** Idade da conta em dias (campo explícito ou pela data de criação). */
function ageDays(a: Account): number | null {
  const n = num(/(accountagedays|agedays|idadedias)/)(a);
  if (n !== null) return n;
  const y = num(/(accountage|idadeconta|ageyears)/)(a);
  if (y !== null) return y * 365;
  const t = createdTime(a);
  return t === null ? null : Math.floor((Date.now() - t) / 86_400_000);
}
const ageYears = (a: Account) => {
  const d = ageDays(a);
  return d === null ? null : d / 365.25;
};

/** Nomes vindos das listas da conta (strings ou objetos com nome), sem duplicar. */
function namesIn(a: Account, keyRe: RegExp): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(a)) {
    if (!keyRe.test(k.toLowerCase().replace(/[^a-z0-9]/g, '')) || !Array.isArray(v)) continue;
    for (const x of v) {
      const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : null;
      const name = typeof x === 'string' ? x : o ? (o.name ?? o.title ?? o.displayName ?? o.game ?? o.gameName) : null;
      if (typeof name === 'string' && name.trim() && !out.includes(name.trim())) out.push(name.trim());
    }
  }
  return out;
}
const optionsFromLists = (keyRe: RegExp, anyLabel: string) => (list: Account[]): FilterOption[] => {
  const names = new Set<string>();
  for (const a of list) for (const n of namesIn(a, keyRe)) names.add(n);
  return [{ value: '', label: anyLabel }, ...[...names].sort((x, y) => x.localeCompare(y, 'pt-BR')).map((n) => ({ value: flat(n), label: n }))];
};
const optionsFromField = (get: (a: Account) => string | null, anyLabel: string, labelOf?: (v: string) => string) => (list: Account[]): FilterOption[] => {
  const vals = new Map<string, string>();
  for (const a of list) {
    const v = get(a);
    if (v && !vals.has(v)) vals.set(v, labelOf ? labelOf(v) : v.toUpperCase());
  }
  return [{ value: '', label: anyLabel }, ...[...vals.entries()].sort((x, y) => x[1].localeCompare(y[1], 'pt-BR')).map(([value, label]) => ({ value, label }))];
};

const country = txt(/^(country|pais|countrycode|country_code)$/);
const INACTIVE: FilterOption[] = [
  { value: '', label: 'Qualquer' },
  { value: '30', label: '+30 dias' },
  { value: '90', label: '+90 dias' },
  { value: '180', label: '+6 meses' },
  { value: '365', label: '+1 ano' },
];
const AGE: FilterOption[] = [
  { value: '', label: 'Qualquer idade' },
  { value: '1', label: '+1 ano' },
  { value: '3', label: '+3 anos' },
  { value: '5', label: '+5 anos' },
  { value: '10', label: '+10 anos' },
];

const price: FilterDef = { id: 'price', label: 'Preço (R$)', kind: 'range', group: 'main', get: (a) => priceOf(a) };
const emailType = (group: string): FilterDef => ({
  id: 'emailType', label: 'Tipo de e-mail', kind: 'select', group,
  options: [{ value: '', label: 'Todos' }, { value: 'og', label: 'E-mail OG' }, { value: 'none', label: 'Sem e-mail' }],
  get: (a) => emailOf(a),
});
const phone = (group: string): FilterDef => ({ id: 'phone', label: 'Telefone vinculado', kind: 'tri', group, triLabels: ['Com', 'Sem'], get: bool(/(phone|telefone|celular|mobile)/) });
const xbox = (group: string): FilterDef => ({ id: 'xbox', label: 'Xbox vinculado', kind: 'tri', group, triLabels: ['Sim', 'Não'], get: bool(/xbox/) });
const psn = (group: string): FilterDef => ({ id: 'psn', label: 'PSN vinculada', kind: 'tri', group, triLabels: ['Sim', 'Não'], get: bool(/(psn|playstation)/) });

/* ------------------------------ ROBLOX ------------------------------ */

const ROBUX = num(/^(robux|robuxbalance|robuxcount|currentrobux|balancerobux)$/);
const POPULAR_RBX = ['Blox Fruits', 'Steal a Brainrot', 'Grow a Garden', 'Murder Mystery 2', 'Adopt Me', 'Pet Simulator 99', 'Dress to Impress', 'Blade Ball', 'Rivals'];
const RBX_GAME_KEYS = /(gamepass|passes|purchase|donation|doaco|spentbygame|gamespend|experiences|games)/;

const ROBLOX: FilterDef[] = [
  {
    id: 'quick', label: 'Atalhos', kind: 'presets', group: 'quick', get: () => null,
    presets: [
      { label: '1.000+ Robux', values: { 'robux:min': '1000' } },
      { label: 'Com Limiteds', values: { 'limiteds:min': '1' } },
      { label: 'Chat de voz', values: { voice: 'yes' } },
      { label: 'E-mail verificado', values: { emailVerified: 'yes' } },
      { label: 'Até R$ 100', values: { 'price:max': '100' } },
    ],
  },
  price,
  { id: 'robux', label: 'Robux', kind: 'range', group: 'main', get: ROBUX },
  { id: 'invValue', label: 'Valor do inventário (Robux)', kind: 'range', group: 'main', get: num(/(inventoryvalue|valorinventario|inventoryworth|totalvalue)/) },
  { id: 'rap', label: 'RAP', kind: 'range', group: 'main', get: num(/^(rap|totalrap|recentaverageprice)$/) },
  { id: 'limiteds', label: 'Limiteds', kind: 'range', group: 'main', get: num(/^(limiteds|limitedcount|limitedscount|totallimiteds)$/) },
  { id: 'emailVerified', label: 'E-mail verificado', kind: 'tri', group: 'main', anyLabel: 'Tanto faz', triLabels: ['Sim', 'Não'], get: bool(/(emailverified|verifiedemail|emailverificado)/) },
  { id: 'voice', label: 'Chat de voz', kind: 'tri', group: 'main', anyLabel: 'Tanto faz', triLabels: ['Sim', 'Não'], get: bool(/(voicechat|voiceenabled|chatdevoz)/) },

  {
    id: 'robuxRange', label: 'Robux', kind: 'presets', group: 'inventory', get: () => null,
    presets: [
      { label: 'Qualquer', values: { 'robux:min': '', 'robux:max': '' } },
      { label: '100–500', values: { 'robux:min': '100', 'robux:max': '500' } },
      { label: '500–1.000', values: { 'robux:min': '500', 'robux:max': '1000' } },
      { label: '1.000–5.000', values: { 'robux:min': '1000', 'robux:max': '5000' } },
      { label: '5.000–10.000', values: { 'robux:min': '5000', 'robux:max': '10000' } },
      { label: '10.000+', values: { 'robux:min': '10000', 'robux:max': '' } },
    ],
  },
  { id: 'robuxSpent', label: 'Robux gastos', kind: 'range', group: 'inventory', get: num(/(robuxspent|spentrobux|totalspent)/) },
  { id: 'ugcRap', label: 'RAP de itens UGC', kind: 'min', group: 'inventory', get: num(/(ugcrap|rapugc)/) },
  { id: 'offsale', label: 'Itens offsale', kind: 'min', group: 'inventory', get: num(/(offsale)/) },
  { id: 'gamepassValue', label: 'Valor em gamepasses', kind: 'min', group: 'inventory', get: num(/(gamepassvalue|gamepassesvalue|passvalue)/) },
  { id: 'robuxReceived', label: 'Robux recebidos', kind: 'min', group: 'inventory', get: num(/(robuxreceived|totalreceived|robuxrecebidos)/) },
  { id: 'credit', label: 'Saldo de crédito', kind: 'min', group: 'inventory', get: num(/(creditbalance|giftcard|credito)/) },
  { id: 'donations', label: 'Doações (Robux)', kind: 'min', group: 'inventory', get: num(/(donations|donated|doacoes)/) },

  { id: 'friends', label: 'Amigos', kind: 'min', group: 'profile', get: num(/^(friends|friendscount|amigos)$/) },
  { id: 'followers', label: 'Seguidores', kind: 'min', group: 'profile', get: num(/^(followers|followerscount|seguidores)$/) },
  { id: 'age', label: 'Idade da conta', kind: 'select', group: 'profile', options: AGE, get: ageYears },
  { id: 'registeredDays', label: 'Registrada há mais de (dias)', kind: 'min', group: 'profile', get: ageDays },
  { id: 'hoursWeek', label: 'Horas jogadas na semana', kind: 'min', group: 'profile', get: num(/(hourslastweek|weekhours|playtimeweek|weeklyhours)/) },
  { id: 'country', label: 'País', kind: 'select', group: 'profile', optionsFrom: optionsFromField(country, 'Qualquer país'), get: country },
  { id: 'excludeCountry', label: 'Excluir país', kind: 'select', group: 'profile', optionsFrom: optionsFromField(country, 'Nenhum'), get: country },
  {
    id: 'ageGroup', label: 'Faixa etária', kind: 'select', group: 'profile',
    options: [{ value: '', label: 'Todas' }, { value: '13', label: '13+' }, { value: '16', label: '16+' }, { value: '18', label: '18+' }],
    get: num(/(agegroup|agebracket|faixaetaria|agerange)/),
  },
  {
    id: 'excludeAgeGroup', label: 'Excluir faixa etária', kind: 'select', group: 'profile',
    options: [{ value: '', label: 'Nenhuma' }, { value: '13', label: 'Menos de 13' }],
    get: num(/(agegroup|agebracket|faixaetaria|agerange)/),
  },

  { id: 'premium', label: 'Roblox Premium', kind: 'tri', group: 'status', triLabels: ['Sim', 'Não'], get: bool(/(premium|robloxpremium)/, /(premiumdays|premiumexpir)/) },
  { id: 'emailVerified2', label: 'E-mail verificado', kind: 'tri', group: 'status', triLabels: ['Sim', 'Não'], get: bool(/(emailverified|verifiedemail|emailverificado)/) },
  { id: 'verifiedBadge', label: 'Selo de verificado', kind: 'tri', group: 'status', triLabels: ['Sim', 'Não'], get: bool(/(verifiedbadge|hasverifiedbadge|verifiedbadge|selo)/) },
  { id: 'ageVerified', label: 'Idade verificada', kind: 'tri', group: 'status', triLabels: ['Sim', 'Não'], get: bool(/(ageverified|idadeverificada|idverified)/) },
  { id: 'voice2', label: 'Chat de voz', kind: 'tri', group: 'status', triLabels: ['Ativo', 'Inativo'], get: bool(/(voicechat|voiceenabled|chatdevoz)/) },
  xbox('status'),
  psn('status'),
  { id: 'notifications', label: 'Notificações', kind: 'tri', group: 'status', triLabels: ['Sim', 'Não'], get: bool(/(notification)/) },

  { id: 'subType', label: 'Tipo de assinatura', kind: 'select', group: 'subscription', optionsFrom: optionsFromField(txt(/(subscriptiontype|premiumtype|tipodeassinatura)/), 'Qualquer', (v) => v), get: txt(/(subscriptiontype|premiumtype|tipodeassinatura)/) },
  { id: 'subDays', label: 'Validade mínima (dias)', kind: 'min', group: 'subscription', get: num(/(premiumdays|subscriptiondays|diasassinatura|premiumexpiresin)/) },
  { id: 'autoRenew', label: 'Renovação automática', kind: 'tri', group: 'subscription', triLabels: ['Sim', 'Não'], get: bool(/(autorenew|renewal|renovacao)/) },

  {
    id: 'gameQuick', label: 'Jogos populares', kind: 'presets', group: 'gamepasses', get: () => null,
    presets: POPULAR_RBX.map((g) => ({ label: g, values: { gameName: flat(g) } })),
  },
  {
    id: 'gameName', label: 'Jogo (gamepass, doação ou gasto)', kind: 'select', group: 'gamepasses', matchText: true,
    optionsFrom: optionsFromLists(RBX_GAME_KEYS, 'Escolha o jogo'),
    get: (a) => flat(namesIn(a, RBX_GAME_KEYS).join(' | ') + ' ' + JSON.stringify(Object.values(a).filter(Array.isArray)).slice(0, 4000)) || null,
    has: (a) => namesIn(a, RBX_GAME_KEYS).length > 0,
  },
  { id: 'gamepassName', label: 'Nome da gamepass', kind: 'text', group: 'gamepasses', placeholder: 'Ex.: 2x Dinheiro', get: (a) => searchableText(a) },
];

/* ------------------------------ ROCKET LEAGUE ------------------------------ */

const RL_ITEMS = /(purchaseditems|boughtitems|items|itens|inventory)/;
const ROCKET: FilterDef[] = [
  { id: 'hours', label: 'Horas', kind: 'range', group: 'rl', get: num(/(hours|horas|playtime)/) },
  { id: 'credits', label: 'Créditos', kind: 'min', group: 'rl', get: num(/(credits|creditos)/) },
  { id: 'paid', label: 'Compras pagas', kind: 'min', group: 'rl', get: num(/(paidpurchases|purchasescount|comprasPagas|purchases)/i) },
  {
    id: 'bought', label: 'Comprou o quê', kind: 'select', group: 'rl', matchText: true,
    optionsFrom: optionsFromLists(RL_ITEMS, 'Qualquer item'),
    get: (a) => flat(namesIn(a, RL_ITEMS).join(' | ')) || null,
    has: (a) => namesIn(a, RL_ITEMS).length > 0,
  },
  { id: 'games', label: 'Jogos', kind: 'min', group: 'account', get: num(/(gamescount|totalgames|^games$|jogos)/) },
  { id: 'balance', label: 'Saldo (R$)', kind: 'min', group: 'account', get: num(/(walletbalance|balance|saldo)/) },
  { id: 'country', label: 'País', kind: 'select', group: 'account', optionsFrom: optionsFromField(country, 'Qualquer país'), get: country },
  { id: 'emailSwap', label: 'Troca de e-mail', kind: 'tri', group: 'account', triLabels: ['Pode', 'Não pode'], get: bool(/(emailchange|changeemail|trocaemail|canchangeemail)/) },
  { ...emailType('account'), kind: 'tri', triLabels: ['E-mail OG', 'Sem e-mail'], get: (a) => (emailOf(a) === 'og' ? true : emailOf(a) === 'none' ? false : null) },
];

/* ------------------------------ UBISOFT ------------------------------ */

const R6_RANKS = /(rank|elo)/;
const UBISOFT: FilterDef[] = [
  { id: 'banned', label: 'Banimento no R6', kind: 'tri', group: 'r6', anyLabel: 'Todas', triLabels: ['Banidas', 'Sem ban'], get: bool(/(banned|ban|banimento)/) },
  { id: 'rank', label: 'Rank', kind: 'select', group: 'r6', optionsFrom: optionsFromField(txt(R6_RANKS), 'Qualquer rank', (v) => v.charAt(0).toUpperCase() + v.slice(1)), get: txt(R6_RANKS) },
  { id: 'level', label: 'Level', kind: 'range', group: 'r6', get: num(/(level|lvl|nivel)/) },
  { id: 'skins', label: 'Skins', kind: 'range', group: 'r6', get: num(/skin/) },
  { id: 'operators', label: 'Operadores (mín.)', kind: 'min', group: 'r6', get: num(/(operators|operadores|operatorcount)/) },
  {
    id: 'operatorName', label: 'Operadores específicos', kind: 'select', group: 'r6', matchText: true,
    optionsFrom: optionsFromLists(/(operators|operadores|operatorlist)/, 'Escolher operadores'),
    get: (a) => flat(namesIn(a, /(operators|operadores|operatorlist)/).join(' | ')) || null,
    has: (a) => namesIn(a, /(operators|operadores|operatorlist)/).length > 0,
  },
  {
    id: 'gameName', label: 'Jogo específico', kind: 'select', group: 'games', matchText: true,
    optionsFrom: optionsFromLists(/(games|gamelist|jogos|library)/, 'Qualquer jogo'),
    get: (a) => flat(namesIn(a, /(games|gamelist|jogos|library)/).join(' | ')) || null,
    has: (a) => namesIn(a, /(games|gamelist|jogos|library)/).length > 0,
  },
  { id: 'gamesCount', label: 'Jogos', kind: 'range', group: 'games', get: num(/(gamescount|totalgames|^games$|jogos)/) },
  { id: 'country', label: 'País', kind: 'select', group: 'account', optionsFrom: optionsFromField(country, 'Qualquer país'), get: country },
  { id: 'age', label: 'Idade da conta', kind: 'select', group: 'account', options: AGE, get: ageYears },
  { id: 'inactive', label: 'Inatividade', kind: 'select', group: 'account', options: INACTIVE, get: (a) => inactiveDays(a) },
  xbox('account'),
  psn('account'),
];

/* ------------------------------ CLASH ROYALE ------------------------------ */

const CLASH: FilterDef[] = [
  {
    id: 'trophies', label: 'Troféus', kind: 'select', group: 'progress', rangeSelect: true,
    options: [
      { value: '', label: 'Qualquer' },
      { value: '0-3000', label: 'Até 3.000' },
      { value: '3000-5000', label: '3.000 – 5.000' },
      { value: '5000-7000', label: '5.000 – 7.000' },
      { value: '7000-9000', label: '7.000 – 9.000' },
      { value: '9000-', label: '9.000+' },
    ],
    get: num(/(trophies|trofeus|trofeu)/, /(highest|max|best|record)/),
  },
  {
    id: 'kingLevel', label: 'King Level', kind: 'select', group: 'progress', rangeSelect: true,
    options: [{ value: '', label: 'Qualquer' }, ...Array.from({ length: 15 }, (_, i) => ({ value: `${i + 1}-`, label: `${i + 1}+` }))],
    get: num(/(kinglevel|kingtowerlevel|explevel|level)/),
  },
  { id: 'royalePass', label: 'Royale Pass', kind: 'tri', group: 'progress', triLabels: ['Com', 'Sem'], get: bool(/(royalepass|passroyale|pass)/) },
];

/* ------------------------------ LEAGUE OF LEGENDS ------------------------------ */

const LOL_REGIONS = ['BR', 'NA', 'EUW', 'EUNE', 'LAN', 'LAS', 'OCE', 'TR', 'RU', 'JP', 'KR'];
const lolElo = (a: Account): string | null => {
  const rank = findValue(a, /(soloq|solorank|rankedsolo|rank|elo|tier)/, /(tft)/);
  if (typeof rank === 'string') return lolTier(rank)?.key ?? null;
  const t = tierOf(a);
  return t;
};
const LOL: FilterDef[] = [
  { id: 'level', label: 'Level', kind: 'min', group: 'account', get: num(/(summonerlevel|level|lvl|nivel)/) },
  { id: 'champions', label: 'Campeões', kind: 'min', group: 'account', get: num(/(champion|campe)/) },
  { id: 'skins', label: 'Skins', kind: 'min', group: 'account', get: num(/skin/) },
  {
    id: 'elo', label: 'Elo', kind: 'elo', group: 'account',
    options: [{ value: '', label: 'Qualquer' }, ...LOL_TIERS.map((t) => ({ value: t.key, label: t.label, icon: t.icon, color: t.color }))],
    get: lolElo,
  },
  {
    id: 'region', label: 'Região', kind: 'select', group: 'account',
    options: [{ value: '', label: 'Todas' }, ...LOL_REGIONS.map((r) => ({ value: r.toLowerCase(), label: r }))],
    get: (a) => {
      const raw = findValue(a, /(region|regiao|server|shard)/);
      return typeof raw === 'string' ? flat(raw) : regionOf(a).label ? flat(regionOf(a).label!) : null;
    },
  },
  phone('account'),
  { id: 'be', label: 'Essência Azul', kind: 'min', group: 'essences', get: num(/(blueessence|^be$|essenciaazul)/) },
  { id: 'rp', label: 'Riot Points', kind: 'min', group: 'essences', get: num(/(riotpoints|^rp$)/) },
  { id: 'mythic', label: 'Essência Mítica', kind: 'min', group: 'essences', get: num(/(mythic|mitica)/) },
  { id: 'orange', label: 'Essência Laranja', kind: 'min', group: 'essences', get: num(/(orangeessence|orange|laranja)/) },
  {
    id: 'tftNote', label: 'Quando o fornecedor não manda dados separados de TFT, a busca usa o título e a descrição do anúncio.',
    kind: 'note', group: 'tft', get: () => null,
  },
  { id: 'tftOnly', label: 'Só anúncios com TFT', kind: 'toggle', group: 'tft', get: (a) => (/\btft\b|teamfight/.test(searchableText(a)) ? true : findValue(a, /tft/) !== null ? true : null), has: () => true },
  {
    id: 'tftRank', label: 'Rank do TFT', kind: 'select', group: 'tft',
    options: [{ value: '', label: 'Qualquer' }, ...LOL_TIERS.map((t) => ({ value: t.key, label: t.label }))],
    get: (a) => {
      const r = findValue(a, /(tftrank|tfttier|ranktft)/);
      return typeof r === 'string' ? lolTier(r)?.key ?? null : null;
    },
  },
  { id: 'tftTerm', label: 'Termo no anúncio', kind: 'text', group: 'tft', placeholder: 'Ex.: Little Legend, Chibi', get: (a) => searchableText(a) },
];

/* ------------------------------ BRAWL STARS ------------------------------ */

const BRAWLER_KEYS = /^(brawlers|brawlerlist|brawlerslist|ownedbrawlers|unlockedbrawlers)$/;
const SKIN_KEYS = /^(skins|brawlerskins|skinlist|skinslist|ownedskins)$/;
const BRAWL: FilterDef[] = [
  { id: 'trophies', label: 'Troféus', kind: 'min', group: 'progress', get: num(/(trophies|trofeus|trofeu)/, /(highest|max|best|record|recorde)/) },
  { id: 'record', label: 'Recorde', kind: 'min', group: 'progress', get: num(/((highest|max|best|record|recorde).*(troph|trofeu))|((troph|trofeu).*(highest|max|best|record|recorde))/) },
  { id: 'level', label: 'Level', kind: 'min', group: 'progress', get: num(/(explevel|level|lvl|nivel)/) },
  { id: 'wins3v3', label: 'Vitórias 3v3', kind: 'min', group: 'progress', get: num(/(3v3|3vs3|trio|threevsthree)/) },
  { id: 'brawlers', label: 'Brawlers', kind: 'min', group: 'brawlers', get: num(/^(brawlers|brawlerscount|brawlercount|totalbrawlers|ownedbrawlers|unlockedbrawlers)$/) },
  { id: 'legendaries', label: 'Lendários', kind: 'min', group: 'brawlers', get: num(/(legendar|lendar)/) },
  { id: 'hypercharges', label: 'Hipercargas', kind: 'min', group: 'brawlers', get: num(/(hypercharge|hipercarga)/) },
  {
    id: 'brawlerName', label: 'Brawlers específicos', kind: 'select', group: 'brawlers', matchText: true,
    optionsFrom: optionsFromLists(BRAWLER_KEYS, 'Qualquer brawler'),
    get: (a) => flat(namesIn(a, BRAWLER_KEYS).join(' | ')) || null,
    has: (a) => namesIn(a, BRAWLER_KEYS).length > 0,
  },
  {
    id: 'skinName', label: 'Skins específicas', kind: 'select', group: 'brawlers', matchText: true,
    optionsFrom: optionsFromLists(SKIN_KEYS, 'Qualquer Skin'),
    get: (a) => flat(namesIn(a, SKIN_KEYS).join(' | ')) || null,
    has: (a) => namesIn(a, SKIN_KEYS).length > 0,
  },
  { id: 'createdSince', label: 'Criada desde', kind: 'date', group: 'account', get: createdTime },
  { id: 'inactiveDays', label: 'Dias inativa', kind: 'min', group: 'account', get: (a) => inactiveDays(a) },
  { id: 'phone', label: 'Celular vinculado', kind: 'tri', group: 'account', triLabels: ['Com', 'Sem'], get: bool(/(phone|telefone|celular|mobile)/) },
  { id: 'brawlPass', label: 'Com Brawl Pass', kind: 'toggle', group: 'account', get: bool(/(brawlpass|haspass|passpremium|premiumpass)/) },
];

/* ------------------------------ STEAM ------------------------------ */

const STEAM: FilterDef[] = [
  { id: 'gameName', label: 'Jogo específico', kind: 'text', group: 'account', placeholder: 'Qualquer jogo', get: (a) => searchableText(a) },
  { id: 'games', label: 'Jogos', kind: 'range', group: 'resources', get: num(/(gamescount|totalgames|jogos|games)/) },
  { id: 'country', label: 'País', kind: 'select', group: 'account', optionsFrom: optionsFromField(country, 'Qualquer país'), get: country },
  { id: 'age', label: 'Idade da conta', kind: 'select', group: 'account', options: AGE, get: ageYears },
  { id: 'inactive', label: 'Inatividade', kind: 'select', group: 'account', options: INACTIVE, get: (a) => inactiveDays(a) },
  xbox('account'),
  psn('account'),
  { id: 'emailSwap', label: 'Troca de e-mail', kind: 'tri', group: 'account', triLabels: ['Pode', 'Não pode'], get: bool(/(emailchange|changeemail|trocaemail|canchange)/) },
  emailType('account'),
  { id: 'level', label: 'Level', kind: 'range', group: 'resources', get: num(/(level|lvl|nivel)/) },
  { id: 'hours', label: 'Horas jogadas', kind: 'range', group: 'resources', get: num(/(hours|horas|playtime)/) },
];

const BASIC: FilterDef[] = [
  { id: 'level', label: 'Level', kind: 'range', group: 'resources', get: num(/(level|lvl|nivel)/) },
  { id: 'skins', label: 'Skins', kind: 'range', group: 'resources', get: num(/skin/) },
];

const BY_GAME: Partial<Record<GameSlug, FilterDef[]>> = {
  roblox: ROBLOX,
  'rocket-league': ROCKET,
  ubisoft: UBISOFT,
  'clash-royale': CLASH,
  'league-of-legends': LOL,
  'brawl-stars': BRAWL,
  steam: STEAM,
};

/** Filtros de cada jogo (VALORANT usa os blocos próprios). */
export function filtersFor(game: GameSlug): FilterDef[] {
  if (game === 'valorant') return [];
  return BY_GAME[game] ?? BASIC;
}

/** Ordem e títulos das seções por jogo. `advanced` = só em "Mais filtros". */
export function groupLayout(game: GameSlug): GroupLayout[] {
  switch (game) {
    case 'roblox':
      return [
        { group: 'quick', title: 'Atalhos rápidos', icon: '⚡' },
        { group: 'main', title: 'Filtros principais', icon: '🎯' },
        { group: 'inventory', title: 'Inventário', icon: '🎒' },
        { group: 'profile', title: 'Perfil', icon: '👤', advanced: true },
        { group: 'status', title: 'Status da conta', icon: '🛡️', advanced: true },
        { group: 'subscription', title: 'Assinatura', icon: '⭐', advanced: true },
        { group: 'gamepasses', title: 'Gamepasses e doações', icon: '🎮', advanced: true },
      ];
    case 'rocket-league':
      return [
        { group: 'rl', title: 'Rocket League', icon: '🚗' },
        { group: 'account', title: 'Conta', icon: '🛡️' },
      ];
    case 'ubisoft':
      return [
        { group: 'r6', title: 'Rainbow Six Siege', icon: '🎯' },
        { group: 'games', title: 'Jogos', icon: '🎮' },
        { group: 'account', title: 'Conta', icon: '🛡️' },
      ];
    case 'clash-royale':
      return [{ group: 'progress', title: 'Progresso', icon: '🏆' }];
    case 'league-of-legends':
      return [
        { group: 'account', title: 'Conta', icon: '👤' },
        { group: 'essences', title: 'Essências e RP', icon: '💎' },
        { group: 'tft', title: 'Teamfight Tactics', icon: '♟️', advanced: true },
      ];
    case 'brawl-stars':
      return [
        { group: 'progress', title: 'Progresso', icon: '🏆' },
        { group: 'brawlers', title: 'Brawlers e skins', icon: '⭐' },
        { group: 'account', title: 'Conta', icon: '👤' },
      ];
    default:
      return [
        { group: 'account', title: 'Conta e segurança', icon: '🛡️' },
        { group: 'resources', title: 'Recursos da conta', icon: '🎒' },
      ];
  }
}

/* ------------------------------------------------------------------ */

export type AdvValues = Record<string, string>;

export function isAdvActive(values: AdvValues): boolean {
  return Object.values(values).some((v) => typeof v === 'string' && v.trim() !== '' && v !== 'all');
}

/** Quantos filtros estão ativos (para o contador do botão "Filtros" no celular). */
export function countActive(values: AdvValues): number {
  const ids = new Set<string>();
  for (const [k, v] of Object.entries(values)) if (typeof v === 'string' && v.trim() !== '') ids.add(k.split(':')[0]);
  return ids.size;
}

/** Valida mínimo/máximo: devolve mensagem quando o mínimo é maior que o máximo. */
export function rangeErrors(defs: FilterDef[], values: AdvValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of defs) {
    if (d.kind !== 'range') continue;
    const min = Number(values[`${d.id}:min`]);
    const max = Number(values[`${d.id}:max`]);
    if (values[`${d.id}:min`] && values[`${d.id}:max`] && Number.isFinite(min) && Number.isFinite(max) && min > max) {
      out[d.id] = 'O mínimo é maior que o máximo.';
    }
  }
  return out;
}

/** Aplica os filtros ativos. Filtros cujo dado não vem da lista são ignorados e listados em `unavailable`. */
export function applyAdvanced(list: Account[], defs: FilterDef[], values: AdvValues): { list: Account[]; unavailable: string[] } {
  const unavailable: string[] = [];
  const active: { def: FilterDef; test: (a: Account) => boolean }[] = [];
  const errs = rangeErrors(defs, values);

  const n = (s?: string) => {
    const x = Number((s ?? '').replace(',', '.'));
    return (s ?? '').trim() !== '' && Number.isFinite(x) && x >= 0 ? x : null;
  };

  for (const def of defs) {
    let test: ((a: Account) => boolean) | null = null;

    if (def.kind === 'range' && !errs[def.id]) {
      const min = n(values[`${def.id}:min`]);
      const max = n(values[`${def.id}:max`]);
      if (min !== null || max !== null) {
        test = (a) => {
          const v = def.get(a);
          return typeof v === 'number' && (min === null || v >= min) && (max === null || v <= max);
        };
      }
    } else if (def.kind === 'min') {
      const min = n(values[def.id]);
      if (min !== null) test = (a) => { const v = def.get(a); return typeof v === 'number' && v >= min; };
    } else if (def.kind === 'tri') {
      const v = values[def.id];
      if (v === 'yes' || v === 'no') test = (a) => def.get(a) === (v === 'yes');
    } else if (def.kind === 'toggle') {
      if (values[def.id] === 'yes') test = (a) => def.get(a) === true;
    } else if (def.kind === 'date') {
      const since = values[def.id] ? new Date(`${values[def.id]}T00:00:00`).getTime() : NaN;
      if (Number.isFinite(since)) test = (a) => { const x = def.get(a); return typeof x === 'number' && x >= since; };
    } else if (def.kind === 'select' || def.kind === 'elo') {
      const v = values[def.id];
      if (v) {
        if (def.rangeSelect) {
          const [lo, hi] = v.split('-').map((x) => (x === '' ? null : Number(x)));
          test = (a) => { const x = def.get(a); return typeof x === 'number' && (lo === null || x >= lo) && (hi === null || hi === undefined || x <= hi); };
        } else if (def.id === 'excludeCountry') {
          test = (a) => { const x = def.get(a); return typeof x === 'string' && x !== v; };
        } else if (def.id === 'excludeAgeGroup') {
          test = (a) => { const x = def.get(a); return typeof x === 'number' && x >= 13; };
        } else if (def.id === 'ageGroup') {
          test = (a) => { const x = def.get(a); return typeof x === 'number' && x >= Number(v); };
        } else if (def.matchText) {
          test = (a) => { const x = def.get(a); return typeof x === 'string' && x.includes(v); };
        } else if (def.id === 'age' || def.id === 'inactive') {
          test = (a) => { const x = def.get(a); return typeof x === 'number' && x >= Number(v); };
        } else if (def.kind === 'elo') {
          test = (a) => def.get(a) === v;
        } else {
          test = (a) => { const x = def.get(a); return typeof x === 'string' && x.includes(v); };
        }
      }
    } else if (def.kind === 'text') {
      const q = flat(values[def.id] ?? '').trim();
      if (q) test = (a) => { const x = def.get(a); return typeof x === 'string' && flat(x).includes(q); };
    }

    if (!test) continue;
    const alwaysData = def.kind === 'text' && def.get === undefined;
    const hasData = alwaysData || list.some((a) => (def.has ? def.has(a) : def.get(a) !== null));
    if (!hasData) {
      unavailable.push(def.label.toLowerCase());
      continue;
    }
    active.push({ def, test });
  }

  return { list: active.length ? list.filter((a) => active.every((f) => f.test(a))) : list, unavailable };
}
