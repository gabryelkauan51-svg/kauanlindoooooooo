import { useEffect, useRef, useState } from 'react';
import BrandLogo from './BrandLogo';
import AccountMenu from './AccountMenu';
import GameCover from './GameCover';
import { useAuth } from '../auth/AuthContext';
import { formatBRL } from '../lib/format';
import { GAMES } from '../lib/games';
import type { AccountTab } from '../lib/router';
import type { GameSlug } from '../types';

export type View = 'shop' | 'account' | 'ranking' | 'other';

interface Props {
  view: View;
  onHome: () => void;
  onGame: (g: GameSlug) => void;
  onAccount: (tab: AccountTab) => void;
  onLogin: () => void;
  onRanking: () => void;
  onReseller: () => void;
  onAdmin: () => void;
  isOwner: boolean;
  pendingCount: number;
}

function GamesMenu({ onGame }: { onGame: (g: GameSlug) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-zinc-300 transition hover:text-white sm:px-3"
      >
        Jogos
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className={`transition ${open ? 'rotate-180' : ''}`} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-50 mt-2 grid w-[min(92vw,30rem)] grid-cols-2 gap-1 rounded-card border border-line bg-card p-2 shadow-soft">
          {GAMES.map((g) => (
            <button
              key={g.slug}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onGame(g.slug);
              }}
              className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm text-zinc-200 transition hover:bg-field hover:text-white"
            >
              <span className="h-8 w-8 shrink-0 overflow-hidden rounded-md"><GameCover game={g.slug} iconClassName="text-sm" /></span>
              <span className="truncate">{g.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Topo fixo: logo, Jogos, Ranking, Revenda, saldo e menu da conta. */
export default function Header({ view, onHome, onGame, onAccount, onLogin, onRanking, onReseller, onAdmin, isOwner, pendingCount }: Props) {
  const { user, profile, loading } = useAuth();
  const balance = typeof profile?.wallet_balance === 'number' && Number.isFinite(profile.wallet_balance) ? profile.wallet_balance : 0;
  const link = (active: boolean) =>
    `hidden items-center rounded-lg px-3 py-1.5 text-sm font-medium transition md:inline-flex ${active ? 'text-white' : 'text-zinc-300 hover:text-white'}`;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <button type="button" onClick={onHome} className="flex shrink-0 items-center" aria-label="Kauan Store, início">
            <BrandLogo className="h-9" />
          </button>
          <nav aria-label="Navegação principal" className="flex items-center">
            <GamesMenu onGame={onGame} />
            <button type="button" onClick={onRanking} aria-current={view === 'ranking' ? 'page' : undefined} className={link(view === 'ranking')}>Ranking</button>
            <button type="button" onClick={onReseller} className={link(false)}>Revenda</button>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              {pendingCount > 0 && (
                <button type="button" onClick={() => onAccount('orders')} className="hidden rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 sm:inline-flex">
                  {pendingCount} {pendingCount === 1 ? 'Pix pendente' : 'Pix pendentes'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onAccount('wallet')}
                aria-label={`Saldo da carteira: ${formatBRL(balance)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1.5 text-sm font-semibold text-white transition hover:border-zinc-500"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-mint" aria-hidden="true">
                  <rect x="3" y="6" width="18" height="13" rx="2.5" />
                  <path d="M16 12.5h2M3 10h18" />
                </svg>
                <span>{profile ? formatBRL(balance) : '—'}</span>
              </button>
              <AccountMenu onOpen={onAccount} isOwner={isOwner} onAdmin={onAdmin} onRanking={onRanking} />
            </>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              disabled={loading}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              Entrar
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
