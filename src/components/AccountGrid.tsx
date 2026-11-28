import AccountCard from './AccountCard';
import Spinner from './Spinner';
import type { Account, GameSlug } from '../types';

interface Props {
  items: Account[];
  game: GameSlug;
  loading: boolean;
  error: string | null;
  page: number;
  /** Total de páginas, quando conhecido. */
  totalPages?: number;
  hasNext: boolean;
  onPage: (p: number) => void;
  onOpen: (a: Account) => void;
  isFavorite: (a: Account) => boolean;
  onFavorite: (a: Account) => void;
  onRetry: () => void;
  /** Mostra o botão "Limpar filtros" quando a lista fica vazia. */
  onClear?: () => void;
}

export default function AccountGrid({ items, game, loading, error, page, totalPages, hasNext, onPage, onOpen, isFavorite, onFavorite, onRetry, onClear }: Props) {
  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
        <p>Não foi possível carregar as contas. {error}</p>
        <button type="button" onClick={onRetry} className="mt-3 rounded-lg border border-red-400/30 px-4 py-2 text-xs font-semibold text-red-100 transition hover:border-red-300">
          Tentar de novo
        </button>
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div className="flex items-center justify-center gap-3 py-24 text-zinc-400">
        <Spinner className="h-6 w-6" /> Carregando contas…
      </div>
    );
  }

  if (!loading && items.length === 0) {
    return (
      <div className="rounded-card border border-line bg-card p-10 text-center text-sm text-muted">
        <p className="text-base font-semibold text-white">Nenhuma conta encontrada</p>
        <p className="mt-1">Nenhuma conta carregada bate com a busca e os filtros escolhidos.</p>
        {onClear && (
          <button type="button" onClick={onClear} className="mt-4 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white">
            Limpar filtros
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={loading ? 'opacity-70 transition' : 'transition'}>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((acc, i) => (
          <AccountCard key={`${String(acc.id)}-${i}`} account={acc} game={game} onOpen={onOpen} favorite={isFavorite(acc)} onFavorite={onFavorite} />
        ))}
      </div>

      {(page > 1 || hasNext) && (
        <nav aria-label="Paginação" className="mt-8 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPage(page - 1)}
            className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Anterior
          </button>
          <span className="text-sm text-zinc-400">
            Página {page}
            {totalPages ? ` de ${totalPages}` : ''}
          </span>
          <button
            type="button"
            disabled={!hasNext || loading}
            onClick={() => onPage(page + 1)}
            className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Próxima
          </button>
        </nav>
      )}
    </div>
  );
}
