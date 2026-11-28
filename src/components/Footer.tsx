import BrandLogo from './BrandLogo';
import GameCover from './GameCover';
import { useAuth } from '../auth/AuthContext';
import { DISCORD_URL, INSTAGRAM_URL } from '../lib/config';
import { GAMES } from '../lib/games';
import type { AccountTab } from '../lib/router';
import type { GameSlug } from '../types';

interface Props {
  onGame: (g: GameSlug) => void;
  onAccount: (tab: AccountTab) => void;
  onLogin: () => void;
  onTerms: () => void;
  onReseller: () => void;
  onRanking: () => void;
}

const linkCls = 'text-left text-sm text-muted transition hover:text-white';
const head = 'mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-300';

/** Rodapé global em 4 colunas: marca, jogos, conta (conforme login) e ajuda. */
export default function Footer({ onGame, onAccount, onLogin, onTerms, onReseller, onRanking }: Props) {
  const { user } = useAuth();
  const account: [string, () => void][] = user
    ? [
        ['Minhas compras', () => onAccount('orders')],
        ['Carteira', () => onAccount('wallet')],
        ['Favoritos', () => onAccount('favorites')],
        ['Cupons', () => onAccount('coupons')],
        ['Perfil', () => onAccount('profile')],
      ]
    : [
        ['Entrar', onLogin],
        ['Criar conta', onLogin],
      ];

  return (
    <footer className="relative mt-16 overflow-hidden border-t border-line bg-bg">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.3fr_2fr_1fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-9" />
          </div>
          <p className="max-w-xs text-sm leading-relaxed text-muted">
            Loja de contas de jogos com pagamentos via Pix, entrega automática nos produtos elegíveis e suporte no Discord.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-mint/20 bg-mint/[0.07] px-3 py-1 text-xs font-semibold text-mint">
              <span className="h-1.5 w-1.5 rounded-full bg-mint" aria-hidden="true" /> Pagamentos via Pix
            </span>
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="Discord da Kauan Store" className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-zinc-300 transition hover:text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.6 5.3A17 17 0 0 0 15.4 4l-.5 1a15.7 15.7 0 0 0-5.8 0l-.5-1a17 17 0 0 0-4.2 1.3C1.8 9.3 1.1 13.2 1.4 17a17 17 0 0 0 5.2 2.6l1.1-1.8c-.6-.2-1.2-.5-1.7-.8l.4-.3a12 12 0 0 0 11.2 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.8a17 17 0 0 0 5.2-2.6c.4-4.4-.7-8.3-3-11.7zM8.5 14.7c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1zm7 0c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1z" /></svg>
            </a>
            {INSTAGRAM_URL && (
              <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label="Instagram da Kauan Store" className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-zinc-300 transition hover:text-white">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" /></svg>
              </a>
            )}
          </div>
        </div>

        <nav aria-label="Jogos">
          <p className={head}>Jogos</p>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5">
            {GAMES.map((g) => (
              <li key={g.slug}>
                <button type="button" onClick={() => onGame(g.slug)} className={`${linkCls} flex items-center gap-2`}>
                  <span className="h-5 w-5 shrink-0 overflow-hidden rounded"><GameCover game={g.slug} iconClassName="text-[10px]" /></span>
                  {g.slug === 'valorant' ? 'VALORANT' : g.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Conta">
          <p className={head}>Conta</p>
          <ul className="space-y-2.5">
            {account.map(([label, fn]) => (
              <li key={label}><button type="button" onClick={fn} className={linkCls}>{label}</button></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Ajuda">
          <p className={head}>Ajuda</p>
          <ul className="space-y-2.5">
            <li><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={linkCls}>Suporte no Discord</a></li>
            <li><button type="button" onClick={onTerms} className={linkCls}>Termos de compra</button></li>
            <li><button type="button" onClick={onReseller} className={linkCls}>Seja revendedor</button></li>
            <li><button type="button" onClick={onRanking} className={linkCls}>Ranking</button></li>
          </ul>
        </nav>
      </div>

      <div className="relative border-t border-line">
        <p aria-hidden="true" className="pointer-events-none select-none whitespace-nowrap text-center text-[18vw] font-bold leading-none tracking-tight text-white/[0.025] lg:text-[11rem]">
          KAUAN STORE
        </p>
        <p className="absolute inset-x-0 bottom-4 text-center text-xs text-muted">© {new Date().getFullYear()} Kauan Store. Todos os direitos reservados.</p>
      </div>
    </footer>
  );
}
