import { useState } from 'react';
import GameCover from './GameCover';
import { GAMES } from '../lib/games';
import type { GameSlug } from '../types';

interface Props {
  onSelect: (g: GameSlug) => void;
}

/** Jogos em destaque (os demais aparecem em "Ver todos"). */
const FEATURED: GameSlug[] = ['valorant', 'fortnite', 'roblox', 'brawl-stars', 'clash-royale', 'steam'];

/** Grade de categorias: cada card abre a página exclusiva do jogo. */
export default function GameCards({ onSelect }: Props) {
  const [all, setAll] = useState(false);
  const list = all ? GAMES : FEATURED.map((s) => GAMES.find((g) => g.slug === s)!).filter(Boolean);

  return (
    <section id="jogos" aria-labelledby="jogos-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="jogos-title" className="font-display text-2xl font-bold tracking-tight">Categorias</h2>
          <p className="mt-1 text-sm text-zinc-400">Escolha um jogo para ver as contas disponíveis.</p>
        </div>
        <button type="button" onClick={() => setAll(!all)} className="text-sm font-semibold text-zinc-300 transition hover:text-white">
          {all ? 'Ver menos' : `Ver todos (${GAMES.length})`}
        </button>
      </div>

      <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        {list.map((g) => (
          <li key={g.slug}>
            <button
              type="button"
              onClick={() => onSelect(g.slug)}
              aria-label={`Abrir ${g.label}`}
              className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line bg-card text-left transition hover:border-zinc-600"
            >
              <div className="relative aspect-[3/4] w-full overflow-hidden bg-bg">
                <GameCover game={g.slug} alt="" iconClassName="text-5xl" imgClassName="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
                <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/80" aria-hidden="true" />
                <div className="absolute inset-x-0 bottom-0 p-3">
                  <h3 className="truncate font-display text-base font-bold leading-tight">{g.label}</h3>
                  <p className="truncate text-xs text-zinc-300">{g.subtitle}</p>
                </div>
              </div>
              <span className="flex items-center justify-between px-3 py-2.5 text-sm font-semibold text-zinc-300 transition group-hover:text-white">
                Ver contas
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </span>
            </button>
          </li>
        ))}

        {!all && (
          <li>
            <button
              type="button"
              onClick={() => setAll(true)}
              className="flex h-full min-h-[14rem] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-card/50 text-sm font-semibold text-zinc-400 transition hover:border-zinc-500 hover:text-white"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-xl" aria-hidden="true">+</span>
              Outros jogos
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
