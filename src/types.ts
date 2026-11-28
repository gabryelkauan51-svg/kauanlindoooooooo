export type GameSlug =
  | 'valorant' | 'fortnite' | 'steam' | 'roblox' | 'league-of-legends'
  | 'clash-royale' | 'genshin-impact' | 'brawl-stars' | 'rocket-league'
  | 'epic-games' | 'ea' | 'ubisoft';

export interface Account extends Record<string, unknown> {
  id?: string | number;
  item_id?: string | number;
  itemId?: string | number;
  price?: number | string | null;
}

export type Skin = string | Record<string, unknown>;
export type Order = 'relevance' | 'best_selling' | 'newest' | 'price_asc' | 'price_desc';

export interface CatalogParams {
  game: GameSlug;
  page: number;
  perPage: number;
  priceFrom?: string;
  priceTo?: string;
  order?: Order;
}

export interface Pagination {
  page?: number;
  perPage?: number;
  total?: number;
  totalPages?: number;
  hasMore?: boolean;
}

export interface CatalogResponse {
  game: GameSlug;
  items: Account[];
  pagination?: Pagination;
}

export interface AccountDetailsResponse {
  account: Account;
  skins?: Skin[];
}

export interface InventoryFilters {
  withSkins: boolean;
  withKnife: boolean;
  minSkins: string;
  minKnives: string;
  minVp: string;
  skinQuery: string;
}

export const EMPTY_INVENTORY: InventoryFilters = {
  withSkins: false, withKnife: false, minSkins: '', minKnives: '', minVp: '', skinQuery: '',
};

export type TierKey =
  | 'unranked' | 'iron' | 'bronze' | 'silver' | 'gold' | 'platinum'
  | 'diamond' | 'ascendant' | 'immortal' | 'radiant';
export type RegionKey = 'br' | 'latam' | 'na' | 'eu' | 'ap' | 'kr';

export interface ValorantFilters {
  tier: TierKey | 'all';
  region: RegionKey | 'all';
  minLevel: string;
  phone: 'all' | 'with' | 'without';
  email: 'all' | 'og' | 'none';
  inactive: '' | '30' | '90' | '180' | '365';
}

export const EMPTY_VALORANT: ValorantFilters = {
  tier: 'all', region: 'all', minLevel: '', phone: 'all', email: 'all', inactive: '',
};

export type OrderStatus = 'pending' | 'paid' | 'delivered' | 'failed';
export type Credentials = string | Record<string, unknown>;

export interface CheckoutResponse {
  orderId: string | number | null;
  externalRef: string;
  accountId: string;
  game: GameSlug;
  displayPrice: number | null;
  chargedAmount: number | null;
  finalPrice?: number | null;
  qrCodeImage: string | null;
  copyPaste: string | null;
  expiresAt: string | null;
}

export interface OrderStatusResponse {
  status: Exclude<OrderStatus, 'delivered'>;
  found: boolean;
  delivered?: boolean;
  credentials?: Credentials | null;
}

export interface WalletCheckoutResponse {
  orderId?: string | number | null;
  externalRef?: string | null;
  finalPrice?: number | null;
  couponCode?: string | null;
  balance?: number | null;
}

export interface StoredOrder {
  externalRef: string;
  game: GameSlug;
  title: string;
  status: OrderStatus;
  finalPrice?: number | null;
  checkout: CheckoutResponse;
  createdAt: string;
}

export interface DbOrder {
  id: string;
  external_ref: string | null;
  order_id: string | null;
  game: GameSlug;
  account_id: string | null;
  title: string | null;
  status: OrderStatus | 'expired' | 'cancelled' | 'canceled';
  final_price: number | null;
  original_price: number | null;
  coupon_code: string | null;
  checkout: CheckoutResponse | null;
  delivery: Credentials | null;
  delivered_at: string | null;
  created_at: string;
}

export interface DbProfile {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  provider: string | null;
  wallet_balance: number;
  active_coupon: string | null;
}

export interface FavoriteSnapshot {
  title: string;
  image: string | null;
  price: number | null;
}

export interface DbFavorite {
  id: string;
  game: GameSlug;
  item_id: string;
  snapshot: FavoriteSnapshot | null;
  created_at: string;
}

export interface DbCoupon {
  id: string;
  code: string;
  percent: number;
  active: boolean;
  created_at: string;
}

export interface WalletTx {
  id: string;
  amount: number;
  kind: string;
  description: string | null;
  created_at: string;
}

export interface NfaTier {
  id: string;
  label: string;
  price: number | null;
  stock: number;
}

interface MailboxMessage {
  id: string;
  from: string;
  subject: string;
  date: string | null;
  code: string | null;
  body: string;
}

export interface MailboxResponse {
  email: string;
  webUrl: string | null;
  latestCode: { code: string; from: string; date: string | null } | null;
  messages: MailboxMessage[];
}
