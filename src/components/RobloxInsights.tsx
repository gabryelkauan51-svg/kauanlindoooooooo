import { useMemo, useState, type ReactNode } from 'react';
import SafeImage, { ImagePlaceholder } from './SafeImage';
import { formatRobux, robloxInvestments, robloxLinks, robloxUserId } from '../lib/roblox';
import { flat } from '../lib/valorant';
import type { Account, Skin } from '../types';

/* ------------------------------ Confira a conta antes de comprar ------------------------------ */

const ExternalIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);

function LinkButton({ href, children, hint }: { href: string | null; children: ReactNode; hint: string }) {
  const cls = 'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-semibold transition';
  if (!href) {
    return (
      <span aria-disabled="true" className={`${cls} cursor-not-allowed border-line bg-bg text-zinc-600`} title="Indisponível para esta conta">
        <span>
          {children}
          <span className="block text-[11px] font-normal text-zinc-600">Indisponível para esta conta</span>
        </span>
        <ExternalIcon />
      </span>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${cls} border-line bg-bg text-zinc-200 hover:border-zinc-500 hover:text-white`}>
      <span>
        {children}
        <span className="block text-[11px] font-normal text-zinc-500">{hint}</span>
      </span>
      <ExternalIcon />
    </a>
  );
}

export function RobloxCheckLinks({ account }: { account: Account }) {
  const id = robloxUserId(account);
  const links = robloxLinks(id);

  return (
    <section aria-labelledby="rbx-check" className="rounded-2xl border border-line bg-card px-5 py-4">
      <h2 id="rbx-check" className="text-base font-bold">Confira a conta antes de comprar</h2>
      <p className="mt-1 text-xs text-zinc-500">Os links abrem em uma nova aba, nos sites oficiais.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <LinkButton href={links.profile} hint="roblox.com">Perfil no Roblox</LinkButton>
        <LinkButton href={links.rolimons} hint="Valor e limiteds">Rolimon's</LinkButton>
        <LinkButton href={links.inventory} hint="roblox.com">Inventário no Roblox</LinkButton>
      </div>
    </section>
  );
}

/* ------------------------------ Onde a conta investiu ------------------------------ */

type Tab = 'games' | 'purchases';
const ALL = '__all__';

export function RobloxInvestments({ account, skins }: { account: Account; skins: Skin[] }) {
  const data = useMemo(() => robloxInvestments(account, skins), [account, skins]);
  const [tab, setTab] = useState<Tab>('games');
  const [query, setQuery] = useState('');
  const [gameFilter, setGameFilter] = useState<string>(ALL);

  const q = flat(query.trim());
  const games = q ? data.games.filter((g) => flat(g.name).includes(q)) : data.games;
  const purchasesSearched = q ? data.purchases.filter((p) => flat(`${p.name} ${p.game}`).includes(q)) : data.purchases;

  const byGame = useMemo(() => {
    const map = new Map<string, typeof purchasesSearched>();
    for (const p of purchasesSearched) map.set(p.game, [...(map.get(p.game) ?? []), p]);
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [purchasesSearched]);

  const groups = gameFilter === ALL ? byGame : byGame.filter(([g]) => g === gameFilter);
  const gameCount = new Set([...data.games.map((g) => g.name), ...data.purchases.map((p) => p.game)]).size;

  const tabBtn = (id: Tab, label: string, count: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${tab === id ? 'bg-card text-white' : 'text-zinc-500 hover:text-zinc-200'}`}
    >
      {label} <span className={tab === id ? 'text-zinc-300' : 'text-zinc-600'}>{count}</span>
    </button>
  );

  return (
    <section aria-labelledby="rbx-invest" className="rounded-2xl border border-line bg-card p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Confira antes de comprar</p>
          <h2 id="rbx-invest" className="text-base font-bold">Onde a conta investiu</h2>
        </div>
        <span className="rounded-full border border-line bg-bg px-3 py-1 text-xs font-semibold text-zinc-300">
          {gameCount} {gameCount === 1 ? 'jogo' : 'jogos'}
        </span>
      </div>

      {data.games.length === 0 && data.purchases.length === 0 ? (
        <p className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-400">
          O cadastro desta conta não informa gastos em jogos nem compras. Use os links acima para conferir o perfil e o inventário.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div role="tablist" aria-label="Investimentos da conta" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-bg p-1">
              {tabBtn('games', 'Gastos por jogo', data.games.length)}
              {tabBtn('purchases', 'Compras', data.purchases.length)}
            </div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar no inventário"
              aria-label="Buscar no inventário"
              className="w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none sm:w-60"
            />
          </div>

          {tab === 'games' &&
            (games.length === 0 ? (
              <p className="text-sm text-zinc-500">{data.games.length ? 'Nenhum jogo com esse nome.' : 'A conta não informa gastos por jogo.'}</p>
            ) : (
              <ul role="tabpanel" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {games.map((g) => (
                  <li key={g.name} className="overflow-hidden rounded-xl border border-line bg-bg">
                    <div className="aspect-square w-full">
                      <SafeImage src={g.image} fallback={<ImagePlaceholder />} />
                    </div>
                    <div className="px-3 py-2">
                      <p className="truncate text-xs font-semibold text-white" title={g.name}>{g.name}</p>
                      <p className="text-[11px] font-semibold text-zinc-400">{formatRobux(g.robux)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ))}

          {tab === 'purchases' && (
            <div role="tabpanel" className="space-y-4">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por jogo">
                {[[ALL, purchasesSearched.length] as const, ...byGame.map(([g, l]) => [g, l.length] as const)].map(([g, n]) => {
                  const on = gameFilter === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setGameFilter(g)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${on ? 'border-zinc-500 bg-white/[0.06] text-white' : 'border-line bg-bg text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'}`}
                    >
                      {g === ALL ? 'Todas' : g} <span className="text-zinc-500">{n}</span>
                    </button>
                  );
                })}
              </div>

              {groups.length === 0 ? (
                <p className="text-sm text-zinc-500">{data.purchases.length ? 'Nenhuma compra com esse filtro.' : 'A conta não informa compras.'}</p>
              ) : (
                groups.map(([game, list]) => (
                  <section key={game} aria-label={`${game}: ${list.length}`}>
                    <div className="mb-2 flex items-center gap-3">
                      <h3 className="truncate text-xs font-bold uppercase tracking-wider text-zinc-300">{game}</h3>
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                      <span className="text-xs font-semibold text-zinc-500">{list.length}</span>
                    </div>
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {list.map((p, i) => (
                        <li key={`${p.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-line bg-bg p-2.5">
                          <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg">
                            <SafeImage src={p.image} fallback={<ImagePlaceholder />} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-white" title={p.name}>{p.name}</span>
                            <span className="block text-[11px] text-zinc-400">{formatRobux(p.robux)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
