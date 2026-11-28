import type { ReactNode } from 'react';
import BrandLogo from './BrandLogo';
import AccountMenu, { type AccountTab } from './AccountMenu';
import { useAuth } from '../auth/AuthContext';
import { formatBRL } from '../lib/format';

export type View = 'shop' | 'account';

interface Props {
  view: View;
  onShop: () => void;
  onAccount: (tab: AccountTab) => void;
  onLogin: () => void;
  pendingCount: number;
}

/** Topo fixo: logo à esquerda, navegação e carteira/conta à direita, numa barra única e alinhada. */
export default function Header({ view, onShop, onAccount, onLogin, pendingCount }: Props) {
  const { user, profile, loading } = useAuth();
  const balance = typeof profile?.wallet_balance === 'number' && Number.isFinite(profile.wallet_balance) ? profile.wallet_balance : 0;

  const tab = (active: boolean, label: ReactNode, onClick: () => void, badge?: number) => (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold transition sm:px-3 ${active ? 'bg-white/[0.06] text-white' : 'text-zinc-400 hover:text-white'}`}
    >
      {label}
      {badge ? <span className="rounded-full bg-amber-400/15 px-1.5 text-[11px] font-bold text-amber-300">{badge}</span> : null}
    </button>
  );

  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 rounded-2xl border border-line bg-[#0F1115]/90 px-3 backdrop-blur sm:px-4">
        <button type="button" onClick={onShop} className="flex shrink-0 items-center gap-2" aria-label="Kauan Store, início">
          <BrandLogo className="h-9" />
        </button>

        <nav aria-label="Navegação principal" className="flex min-w-0 items-center gap-1">
          {tab(view === 'shop', 'Loja', onShop)}
          {tab(
            view === 'account',
            <>
              <span className="hidden sm:inline">Minhas compras</span>
              <span className="sm:hidden">Pedidos</span>
            </>,
            () => (user ? onAccount('orders') : onLogin()),
            pendingCount > 0 ? pendingCount : undefined,
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => onAccount('wallet')}
                aria-label={`Saldo da carteira: ${formatBRL(balance)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.07] px-2.5 py-1.5 text-sm font-semibold text-emerald-300 transition hover:border-emerald-500/40"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="6" width="18" height="13" rx="2.5" />
                  <path d="M16 12.5h2M3 10h18" />
                </svg>
                <span className="hidden sm:inline">{profile ? formatBRL(balance) : '—'}</span>
              </button>
              <AccountMenu onOpen={onAccount} />
            </>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              disabled={loading}
              className="rounded-lg bg-brand px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg disabled:opacity-60"
            >
              Entrar
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
