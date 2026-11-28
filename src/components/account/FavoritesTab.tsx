import SafeImage from '../SafeImage';
import { formatBRL } from '../../lib/format';
import { gameInfo } from '../../lib/games';
import type { DbFavorite, DbOrder } from '../../types';

interface Props {
  favorites: DbFavorite[];
  orders: DbOrder[];
  loading: boolean;
  onOpen: (f: DbFavorite) => void;
  onRemove: (f: DbFavorite) => void;
  onOpenOrder: (o: DbOrder) => void;
}

/** Pedido pago/entregue ligado ao favorito (pelo order_id gravado na compra, ou pela mesma conta). */
export function purchasedOrder(f: Pick<DbFavorite, 'game' | 'item_id' | 'order_id'>, orders: DbOrder[]): DbOrder | null {
  const done = orders.filter((o) => o.status === 'paid' || o.status === 'delivered');
  return done.find((o) => o.id === f.order_id) ?? done.find((o) => o.game === f.game && o.account_id === f.item_id) ?? null;
}

export default function FavoritesTab({ favorites, orders, loading, onOpen, onRemove, onOpenOrder }: Props) {
  if (loading && favorites.length === 0) return <p className="py-10 text-center text-sm text-muted">Carregando favoritos…</p>;
  if (favorites.length === 0) {
    return <div className="rounded-card border border-line bg-card p-10 text-center text-sm text-muted">Você ainda não favoritou nada. Toque no coração de uma conta para guardar aqui. Contas compradas entram aqui sozinhas.</div>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {favorites.map((f) => {
        const info = gameInfo(f.game);
        const s = f.snapshot ?? {};
        const order = purchasedOrder(f, orders);
        return (
          <li key={f.id} className="flex gap-3 rounded-card border border-line bg-card p-3">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-bg">
              <SafeImage src={typeof s.image === 'string' ? s.image : null} alt="" className="h-full w-full object-cover" fallback={<span className="flex h-full w-full items-center justify-center text-2xl" aria-hidden="true">{info.emoji}</span>} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{info.label}</p>
                {order && <span className="rounded-full border border-mint/25 bg-mint/10 px-2 text-[10px] font-semibold text-mint">Já comprado</span>}
              </div>
              <p className="truncate text-sm font-bold" title={typeof s.title === 'string' ? s.title : undefined}>{typeof s.title === 'string' ? s.title : `Conta #${f.item_id}`}</p>
              <p className="text-sm font-bold">{formatBRL(typeof s.price === 'number' ? s.price : null)}</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                {order ? (
                  <button type="button" onClick={() => onOpenOrder(order)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-dark">Ver minha compra</button>
                ) : (
                  <button type="button" onClick={() => onOpen(f)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-dark">Ver conta</button>
                )}
                <button type="button" onClick={() => onRemove(f)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500">Remover</button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
