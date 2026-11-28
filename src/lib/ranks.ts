import { flat } from './valorant';

/**
 * Emblemas oficiais de elo, carregados das CDNs públicas da comunidade que espelham os arquivos do jogo
 * (valorant-api.com e CommunityDragon). Se a imagem falhar, o componente usa um emblema próprio na cor do elo.
 */

/* ------------------------------ VALORANT ------------------------------ */

const VAL_SET = '03621f52-342b-cf4e-4f86-9350a49c6d04'; // Episode5_CompetitiveTierDataTable (valorant-api.com)

const VAL_TIERS: { re: RegExp; base: number; color: string; label: string }[] = [
  { re: /(ferro|iron)/, base: 3, color: '#7C838D', label: 'Ferro' },
  { re: /bronze/, base: 6, color: '#A0723F', label: 'Bronze' },
  { re: /(prata|silver)/, base: 9, color: '#A8AFBA', label: 'Prata' },
  { re: /(ouro|gold)/, base: 12, color: '#C9A64B', label: 'Ouro' },
  { re: /(platina|platinum)/, base: 15, color: '#5FB6C4', label: 'Platina' },
  { re: /(diamante|diamond)/, base: 18, color: '#9D8CE6', label: 'Diamante' },
  { re: /(ascendente|ascendant)/, base: 21, color: '#4FB58A', label: 'Ascendente' },
  { re: /(imortal|immortal)/, base: 24, color: '#C95A66', label: 'Imortal' },
  { re: /(radiante|radiant)/, base: 27, color: '#E3CF8A', label: 'Radiante' },
];

export interface RankBadge {
  label: string;
  color: string;
  icon: string | null;
}

/** "Diamante 1", "Gold 3", "Radiant" → ícone oficial do tier. */
export function valorantRank(text: string | null | undefined): RankBadge | null {
  if (!text) return null;
  const t = flat(text);
  const tier = VAL_TIERS.find((x) => x.re.test(t));
  if (!tier) return null;
  const div = Number(t.match(/\b([123])\b/)?.[1] ?? 1);
  const n = tier.base === 27 ? 27 : tier.base + Math.min(2, Math.max(0, div - 1));
  return { label: text.trim(), color: tier.color, icon: `https://media.valorant-api.com/competitivetiers/${VAL_SET}/${n}/smallicon.png` };
}

/* ------------------------------ LEAGUE OF LEGENDS ------------------------------ */

const CD = 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests';

export interface LolTier {
  key: string;
  label: string;
  color: string;
  icon: string;
  re: RegExp;
}

export const LOL_TIERS: LolTier[] = [
  { key: 'iron', label: 'Ferro', color: '#7C838D', icon: `${CD}/iron.svg`, re: /(ferro|iron)/ },
  { key: 'bronze', label: 'Bronze', color: '#A0723F', icon: `${CD}/bronze.svg`, re: /bronze/ },
  { key: 'silver', label: 'Prata', color: '#A8AFBA', icon: `${CD}/silver.svg`, re: /(prata|silver)/ },
  { key: 'gold', label: 'Ouro', color: '#C9A64B', icon: `${CD}/gold.svg`, re: /(ouro|gold)/ },
  { key: 'platinum', label: 'Platina', color: '#5FB6C4', icon: `${CD}/platinum.svg`, re: /(platina|platinum)/ },
  { key: 'emerald', label: 'Esmeralda', color: '#3FAF7C', icon: `${CD}/emerald.svg`, re: /(esmeralda|emerald)/ },
  { key: 'diamond', label: 'Diamante', color: '#7E9BE6', icon: `${CD}/diamond.svg`, re: /(diamante|diamond)/ },
  { key: 'master', label: 'Mestre', color: '#B46BD9', icon: `${CD}/master.svg`, re: /(mestre|master)/ },
  { key: 'grandmaster', label: 'Grão-Mestre', color: '#D9534F', icon: `${CD}/grandmaster.svg`, re: /(grao.?mestre|grand ?master)/ },
  { key: 'challenger', label: 'Desafiante', color: '#E3C96A', icon: `${CD}/challenger.svg`, re: /(desafiante|challenger)/ },
  { key: 'unranked', label: 'Sem elo', color: '#85858F', icon: `${CD}/unranked.svg`, re: /(sem elo|unranked|unrank|sem rank)/ },
];

/** Elo do LoL a partir do texto (grão-mestre antes de mestre). */
export function lolTier(text: string | null | undefined): LolTier | null {
  if (!text) return null;
  const t = flat(text);
  const order = ['grandmaster', 'challenger', 'master', 'unranked', 'emerald', 'diamond', 'platinum', 'gold', 'silver', 'bronze', 'iron'];
  for (const k of order) {
    const tier = LOL_TIERS.find((x) => x.key === k)!;
    if (tier.re.test(t)) return tier;
  }
  return null;
}
