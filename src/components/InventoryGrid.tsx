import { useMemo, useState } from 'react';
import SafeImage, { ImagePlaceholder } from './SafeImage';
import { toInventoryItem, type InventoryItem } from '../lib/account';
import { categoryTabs, classColor, classPills, itemClass, matchesQuery } from '../lib/inventory';
import { flat } from '../lib/valorant';
import type { GameSlug, Skin } from '../types';

interface Props {
  skins: Skin[];
  game: GameSlug;
}

const PAGE = 60;
const ALL = '__all__';

/** Tons por jogo. Fortnite recebe um roxo bem fraco para se diferenciar sem pesar. */
const TONE: Partial<Record<GameSlug, { card: string; pillOn: string; tabOn: string }>> = {
  fortnite: {
    card: 'border-[#7C5CE6]/15 bg-[#7C5CE6]/[0.035]',
    pillOn: 'border-[#7C5CE6]/40 bg-[#7C5CE6]/10 text-white',
    tabOn: 'bg-[#7C5CE6]/10 text-white',
  },
};
const DEFAULT_TONE = {
  card: 'border-line bg-bg',
  pillOn: 'border-zinc-500 bg-white/[0.06] text-white',
  tabOn: 'bg-card text-white',
};

function ItemCard({ item, label, color, tone }: { item: InventoryItem; label: string; color: string; tone: string }) {
  return (
    <li className={`flex flex-col overflow-hidden rounded-xl border ${tone}`}>
      <div className="relative flex aspect-[4/3] items-center justify-center p-3">
        <SafeImage
          src={item.image}
          className="max-h-full max-w-full object-contain"
          fallback={<ImagePlaceholder className="rounded-lg bg-transparent" />}
        />
      </div>
      <div className="min-w-0 border-t border-white/[0.04] px-3 py-2">
        <p className="truncate text-xs font-semibold text-white" title={item.name}>
          {item.name}
        </p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-500">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
          <span className="truncate">
            {item.isKnife ? 'Faca' : label}
            {item.extra ? ` · ${item.extra}` : ''}
          </span>
        </p>
      </div>
    </li>
  );
}

export default function InventoryGrid({ skins, game }: Props) {
  const items = useMemo(() => (Array.isArray(skins) ? skins : []).map(toInventoryItem), [skins]);
  const tabs = useMemo(() => categoryTabs(items, game), [items, game]);
  const tone = TONE[game] ?? DEFAULT_TONE;

  const [tabKey, setTabKey] = useState<string | null>(null);
  const [pill, setPill] = useState<string>(ALL);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const active = tabs.find((t) => t.key === tabKey) ?? tabs.find((t) => t.items.length > 0) ?? tabs[0];
  const q = flat(query.trim());

  // Contadores das pílulas consideram a busca atual (filtro em tempo real).
  const searched = useMemo(() => (active ? active.items.filter((i) => matchesQuery(i, q)) : []), [active, q]);
  const pills = useMemo(() => classPills(searched, game), [searched, game]);
  const filtered = pill === ALL ? searched : searched.filter((i) => itemClass(i, game) === pill);

  const groups = useMemo(() => {
    const map = new Map<string, InventoryItem[]>();
    for (const it of filtered) {
      const c = itemClass(it, game);
      map.set(c, [...(map.get(c) ?? []), it]);
    }
    const order = pills.map((p) => p.label);
    return [...map.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [filtered, pills, game]);

  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-400">
        A lista detalhada de itens desta conta não está disponível agora. Os totais acima vêm do cadastro da conta.
      </p>
    );
  }

  const showPills = game === 'valorant' || game === 'fortnite' || pills.filter((p) => p.count > 0).length > 1;
  let budget = limit;

  return (
    <div className="space-y-4">
      {/* Abas de categoria + busca */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Categorias do inventário" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-bg p-1">
          {tabs.map((t) => {
            const on = t.key === active?.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setTabKey(t.key);
                  setPill(ALL);
                  setLimit(PAGE);
                }}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${on ? tone.tabOn : 'text-zinc-500 hover:text-zinc-200'}`}
              >
                {t.label} <span className={on ? 'text-zinc-300' : 'text-zinc-600'}>{t.items.length}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-60">
          <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Buscar no inventário"
            aria-label="Buscar no inventário"
            className="w-full rounded-lg border border-line bg-bg py-1.5 pl-8 pr-3 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Filtros de classe/raridade */}
      {showPills && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por classe ou raridade">
          {[{ label: ALL, count: searched.length }, ...pills].map((p) => {
            const on = pill === p.label;
            const name = p.label === ALL ? 'Todas' : p.label;
            const empty = p.count === 0 && p.label !== ALL;
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={on}
                disabled={empty && !on}
                onClick={() => {
                  setPill(p.label);
                  setLimit(PAGE);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition disabled:cursor-default disabled:opacity-40 ${
                  on ? tone.pillOn : 'border-line bg-bg text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {p.label !== ALL && <span className="h-1.5 w-1.5 rounded-full" style={{ background: classColor(p.label, game) }} aria-hidden="true" />}
                {name}
                <span className="text-zinc-500">{p.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Seções agrupadas */}
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-500">
          {active && active.items.length === 0 ? `Nenhum item em ${active.label.toLowerCase()} nesta conta.` : 'Nenhum item com esse filtro.'}
        </p>
      ) : (
        <div className="space-y-6" role="tabpanel">
          {groups.map(([label, list]) => {
            if (budget <= 0) return null;
            const shown = list.slice(0, budget);
            budget -= shown.length;
            const color = classColor(label, game);
            return (
              <section key={label} aria-label={`${label}: ${list.length}`}>
                <div className="mb-3 flex items-center gap-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">{label}</h3>
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                  <span className="text-xs font-semibold text-zinc-500">{list.length.toLocaleString('pt-BR')}</span>
                </div>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {shown.map((it, i) => (
                    <ItemCard key={`${it.name}-${i}`} item={it} label={label} color={color} tone={tone.card} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {filtered.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE)}
          className="mx-auto block rounded-lg border border-line px-5 py-2 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
        >
          Mostrar mais ({(filtered.length - limit).toLocaleString('pt-BR')})
        </button>
      )}
    </div>
  );
}
