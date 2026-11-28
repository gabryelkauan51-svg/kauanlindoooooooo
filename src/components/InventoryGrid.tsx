import { useMemo, useState } from 'react';
import Modal from './Modal';
import SafeImage, { ImagePlaceholder } from './SafeImage';
import { toInventoryItem, type InventoryItem } from '../lib/account';
import { categoryTabs, classPills, classify, matchesQuery, type ItemClass } from '../lib/inventory';
import { flat } from '../lib/valorant';
import type { GameSlug, Skin } from '../types';

interface Props {
  skins: Skin[];
  game: GameSlug;
}

const PAGE = 72;
const ALL = '__all__';

/** Ampliação da imagem do item (Esc ou clique fora fecham). */
function Zoom({ item, cls, onClose }: { item: InventoryItem; cls: ItemClass; onClose: () => void }) {
  return (
    <Modal onClose={onClose} label={`Imagem ampliada: ${item.name}`}>
      <div className="p-5">
        <div className="flex aspect-square items-center justify-center rounded-xl border p-6" style={{ background: `${cls.color}14`, borderColor: `${cls.color}4d` }}>
          <SafeImage src={item.image} className="max-h-full max-w-full object-contain" loading="eager" fallback={<ImagePlaceholder className="bg-transparent" />} />
        </div>
        <p className="mt-3 text-center text-base font-semibold text-white">{item.name}</p>
        <p className="text-center text-xs font-semibold" style={{ color: cls.color }}>{[cls.label, item.series, item.category].filter(Boolean).join(' · ')}</p>
      </div>
    </Modal>
  );
}

function ItemCard({ item, cls }: { item: InventoryItem; cls: ItemClass }) {
  const [zoom, setZoom] = useState(false);
  return (
    <li className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={() => item.image && setZoom(true)}
        aria-label={item.image ? `Ampliar ${item.name}` : item.name}
        className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl border p-2.5 transition hover:brightness-125"
        style={{ background: `${cls.color}14`, borderColor: `${cls.color}4d` }}
      >
        <SafeImage src={item.image} className="max-h-full max-w-full object-contain" fallback={<ImagePlaceholder className="bg-transparent" />} />
      </button>
      {zoom && <Zoom item={item} cls={cls} onClose={() => setZoom(false)} />}
      <p className="line-clamp-2 w-full text-center text-[11px] leading-tight text-zinc-400" title={item.name}>
        {item.name}
      </p>
    </li>
  );
}

export default function InventoryGrid({ skins, game }: Props) {
  const items = useMemo(() => (Array.isArray(skins) ? skins : []).map(toInventoryItem), [skins]);
  const tabs = useMemo(() => categoryTabs(items, game), [items, game]);

  const [tabKey, setTabKey] = useState<string | null>(null);
  const [pill, setPill] = useState<string>(ALL);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const active = tabs.find((t) => t.key === tabKey) ?? tabs.find((t) => t.items.length > 0) ?? tabs[0];
  const q = flat(query.trim());

  // Busca em tempo real; os contadores das pílulas seguem a busca.
  const searched = useMemo(() => (active ? active.items.filter((i) => matchesQuery(i, q)) : []), [active, q]);
  const pills = useMemo(() => classPills(searched, game), [searched, game]);
  const filtered = pill === ALL ? searched : searched.filter((i) => classify(i, game).label === pill);

  const groups = useMemo(() => {
    const map = new Map<string, { cls: ItemClass; list: InventoryItem[] }>();
    for (const it of filtered) {
      const c = classify(it, game);
      const g = map.get(c.label);
      if (g) g.list.push(it);
      else map.set(c.label, { cls: c, list: [it] });
    }
    const order = pills.map((p) => p.label);
    return [...map.values()].sort((a, b) => order.indexOf(a.cls.label) - order.indexOf(b.cls.label));
  }, [filtered, pills, game]);

  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-400">
        A lista detalhada de itens desta conta não está disponível agora. Os totais acima vêm do cadastro da conta.
      </p>
    );
  }

  // Fortnite: fundo roxo bem fraco para diferenciar sem pesar.
  const shell = game === 'fortnite' ? 'rounded-2xl border border-[#8965E8]/10 bg-[#8965E8]/[0.03] p-3 sm:p-4' : '';
  let budget = limit;

  return (
    <div className={`space-y-4 ${shell}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Categorias do inventário" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-bg p-1">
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
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${on ? 'bg-card text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {t.label}
                <span className={`rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-amber-400/90 text-zinc-900' : 'bg-white/[0.06] text-zinc-500'}`}>{t.items.length}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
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
            className="w-full rounded-full border border-line bg-bg py-2 pl-9 pr-4 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
          />
        </div>
      </div>

      {pills.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por classe, raridade ou série">
          {[{ label: ALL, color: '', series: false, count: searched.length }, ...pills].map((p) => {
            const on = pill === p.label;
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setPill(p.label);
                  setLimit(PAGE);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  on ? 'border-zinc-500 bg-white/[0.07] text-white' : 'border-line bg-bg text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {p.label !== ALL && <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />}
                {p.label === ALL ? 'Todas' : p.label}
                <span className="text-zinc-500">{p.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-500">
          {active && active.items.length === 0 ? `Nenhum item em ${active.label.toLowerCase()} nesta conta.` : 'Nenhum item com esse filtro.'}
        </p>
      ) : (
        <div className="space-y-6" role="tabpanel">
          {groups.map(({ cls, list }) => {
            if (budget <= 0) return null;
            const shown = list.slice(0, budget);
            budget -= shown.length;
            return (
              <section key={cls.label} aria-label={`${cls.label}: ${list.length}`}>
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: cls.color }} aria-hidden="true" />
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: cls.color }}>{cls.label}</h3>
                  {cls.series && <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Série</span>}
                  <span className="h-px flex-1" style={{ background: `${cls.color}40` }} aria-hidden="true" />
                  <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold text-zinc-400">{list.length.toLocaleString('pt-BR')}</span>
                </div>
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8">
                  {shown.map((it, i) => (
                    <ItemCard key={`${it.name}-${i}`} item={it} cls={cls} />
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
