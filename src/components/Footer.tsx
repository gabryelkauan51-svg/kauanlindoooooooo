import BrandLogo from './BrandLogo';
import { DISCORD_SUPPORT, type AccountTab } from './AccountMenu';
import { GAMES } from '../lib/games';
import type { GameSlug } from '../types';

interface Props {
  onGame: (g: GameSlug) => void;
  onAccount: (tab: AccountTab) => void;
}

const TERMS_URL = import.meta.env.VITE_TERMS_URL;
const INSTAGRAM = import.meta.env.VITE_INSTAGRAM_URL;
const linkCls = 'text-left text-sm text-zinc-400 transition hover:text-white';

/** Rodapé da Kauan Store: marca, jogos, conta e ajuda. */
export default function Footer({ onGame, onAccount }: Props) {
  return (
    <footer className="mt-10 border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.3fr_2fr_1fr_1fr]">
        <div className="space-y-4">
          <BrandLogo className="h-10" />
          <p className="max-w-xs text-sm leading-relaxed text-zinc-400">
            Loja de contas de jogos com entrega automática. Você paga com Pix e recebe os dados na hora, com suporte no Discord.
          </p>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/[0.07] px-3 py-1 text-xs font-semibold text-emerald-300">
            Pagamentos via Pix
          </span>
        </div>

        <nav aria-label="Jogos">
          <p className="mb-3 text-sm font-bold">Jogos</p>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-2">
            {GAMES.map((g) => (
              <li key={g.slug}>
                <button type="button" onClick={() => onGame(g.slug)} className={linkCls}>
                  {g.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Conta">
          <p className="mb-3 text-sm font-bold">Conta</p>
          <ul className="space-y-2">
            <li><button type="button" onClick={() => onAccount('orders')} className={linkCls}>Minhas compras</button></li>
            <li><button type="button" onClick={() => onAccount('wallet')} className={linkCls}>Carteira</button></li>
            <li><button type="button" onClick={() => onAccount('favorites')} className={linkCls}>Favoritos</button></li>
            <li><button type="button" onClick={() => onAccount('coupons')} className={linkCls}>Cupons</button></li>
          </ul>
        </nav>

        <nav aria-label="Ajuda">
          <p className="mb-3 text-sm font-bold">Ajuda</p>
          <ul className="space-y-2">
            <li><a href={DISCORD_SUPPORT} target="_blank" rel="noopener noreferrer" className={linkCls}>Suporte no Discord</a></li>
            {TERMS_URL && <li><a href={TERMS_URL} target="_blank" rel="noopener noreferrer" className={linkCls}>Termos de compra</a></li>}
            {INSTAGRAM && <li><a href={INSTAGRAM} target="_blank" rel="noopener noreferrer" className={linkCls}>Instagram</a></li>}
          </ul>
        </nav>
      </div>
      <p className="border-t border-line py-5 text-center text-xs text-zinc-600">© {new Date().getFullYear()} Kauan Store</p>
    </footer>
  );
}
