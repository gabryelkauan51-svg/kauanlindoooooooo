import { GAMES } from '../lib/games';
import type { GameSlug } from '../types';

interface Props {
  onSelect: (g: GameSlug) => void;
}

/** Topo da loja: título e atalhos rápidos para cada jogo. */
export default function Hero({ onSelect }: Props) {
  return (
    <section aria-labelledby="hero-title" className="mx-auto max-w-5xl px-4 pb-2 pt-12 text-center sm:pt-16">
      <p className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-1.5 text-xs font-semibold text-zinc-300">
        <span className="h-1.5 w-1.5 rounded-full bg-pix" aria-hidden="true" />
        Pague com Pix, receba na hora
      </p>

      <h1 id="hero-title" className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">
        Encontre sua conta
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-sm text-muted sm:text-base">
        Contas de VALORANT, Fortnite, Roblox, League of Legends e mais, com entrega automática na Kauan Store.
      </p>

      <nav aria-label="Atalhos de jogos" className="mt-8 flex flex-wrap justify-center gap-2">
        {GAMES.map((g) => (
          <button
            key={g.slug}
            type="button"
            onClick={() => onSelect(g.slug)}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            <span aria-hidden="true">{g.emoji}</span>
            {g.label}
          </button>
        ))}
      </nav>
    </section>
  );
}
