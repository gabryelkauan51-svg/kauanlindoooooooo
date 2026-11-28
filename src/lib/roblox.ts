import { safeImageUrl } from './account';
import type { Account, Skin } from '../types';

const GAME_KEYS = ['game', 'gameName', 'game_name', 'universe', 'experience', 'place'];
const IMAGE_KEYS = ['image', 'imageUrl', 'image_url', 'icon', 'thumbnail'];
const robuxFormatter = new Intl.NumberFormat('pt-BR');

function firstText(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function firstImage(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const image = safeImageUrl(record[key]);
    if (image) return image;
  }
  return null;
}

export function robloxAvatar(account: Account): string | null {
  return firstImage(account, ['robloxAvatar', 'roblox_avatar', 'avatarUrl', 'avatar_url', 'avatar', 'avatarThumbnail']);
}

export function robloxUserId(account: Account): string | null {
  for (const key of ['robloxUserId', 'roblox_user_id', 'robloxId', 'roblox_id', 'userId', 'user_id']) {
    const value = account[key];
    if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
    if (typeof value === 'string' && /^[1-9]\d*$/.test(value.trim())) return value.trim();
  }
  return null;
}

export function robloxLinks(id: string | null) {
  const profile = id ? `https://www.roblox.com/users/${id}` : null;
  return {
    profile: profile ? `${profile}/profile` : null,
    rolimons: id ? `https://www.rolimons.com/player/${id}` : null,
    inventory: profile ? `${profile}/inventory` : null,
  };
}

interface Investment {
  name: string;
  robux: number | null;
  image: string | null;
}

function robuxOf(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    const amount = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
    if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0) return amount;
  }
  return null;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry))
    : [];
}

export function robloxInvestments(account: Account, skins: Skin[]) {
  const games = new Map<string, Investment>();
  for (const entry of records(account.gameSpending ?? account.game_spending ?? account.robloxGames ?? account.games)) {
    const name = firstText(entry, [...GAME_KEYS, 'name', 'title']);
    if (!name) continue;
    const robux = robuxOf(entry, ['robux', 'robuxSpent', 'robux_spent', 'spent']);
    if (robux !== null) games.set(name, { name, robux, image: firstImage(entry, IMAGE_KEYS) });
  }

  const purchases: (Investment & { game: string })[] = [];
  const seen = new Set<string>();
  const inferredGames = new Map<string, Investment>();
  for (const entry of [...records(account.purchases ?? account.robloxPurchases ?? account.gamePasses), ...records(skins)]) {
    const name = firstText(entry, ['name', 'title', 'displayName', 'display_name']);
    const game = firstText(entry, GAME_KEYS);
    if (!name || !game) continue;
    const key = JSON.stringify([game, name]);
    if (seen.has(key)) continue;
    seen.add(key);
    const robux = robuxOf(entry, ['robux', 'priceInRobux', 'price_in_robux', 'robuxPrice', 'robux_price', 'price']);
    purchases.push({ name, game, robux, image: firstImage(entry, IMAGE_KEYS) });
    if (!games.has(game) && robux !== null) {
      const total = (inferredGames.get(game)?.robux ?? 0) + robux;
      inferredGames.set(game, { name: game, robux: total, image: null });
    }
  }

  return {
    games: [...games.values(), ...inferredGames.values()].sort((left, right) => (right.robux ?? 0) - (left.robux ?? 0)),
    purchases,
  };
}

export function formatRobux(robux: number | null): string {
  return robux === null ? 'Valor não informado' : `${robuxFormatter.format(robux)} Robux`;
}
