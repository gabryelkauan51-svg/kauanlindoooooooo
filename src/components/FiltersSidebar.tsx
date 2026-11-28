import { EloRegionSection, SecuritySection } from './ValorantFilterBlocks';
import AdvancedFilters from './AdvancedFilters';
import { Section, Toggle, inputCls } from './FilterSection';
import type { AdvValues, FilterDef } from '../lib/filters';
import type { Account, GameSlug, InventoryFilters, ValorantFilters } from '../types';

export interface PriceRange {
  label: string;
  from: string;
  to: string;
}

/** Faixas sobre o preço FINAL exibido no card (já com margem). */
export const PRICE_RANGES: PriceRange[] = [
  { label: 'Qualquer', from: '', to: '' },
  { label: 'Até R$ 30', from: '', to: '30' },
  { label: 'R$ 30–80', from: '30', to: '80' },
  { label: 'R$ 80–200', from: '80', to: '200' },
  { label: 'R$ 200–500', from: '200', to: '500' },
  { label: 'R$ 500–1 mil', from: '500', to: '1000' },
  { label: 'R$ 1–2,5 mil', from: '1000', to: '2500' },
  { label: 'R$ 2,5–5 mil', from: '2500', to: '5000' },
];

interface Props {
  game: GameSlug;
  priceIndex: number;
  onPrice: (index: number) => void;
  inventory: InventoryFilters;
  onInventory: (f: InventoryFilters) => void;
  valorant: ValorantFilters;
  onValorant: (f: ValorantFilters) => void;
  advDefs: FilterDef[];
  adv: AdvValues;
  onAdv: (v: AdvValues) => void;
  onClear: () => void;
  /** Filtros de inventário que a lista atual não permite aplicar (a API não traz o dado). */
  unavailable: string[];
  /** Contas carregadas (para montar opções dinâmicas dos filtros). */
  items: Account[];
}

/** Atalhos de faixa de preço do Brawl Stars (índices em PRICE_RANGES). */
const BRAWL_SHORTCUTS = ['R$ 200–500', 'R$ 500–1 mil', 'R$ 1–2,5 mil', 'R$ 2,5–5 mil'];

export default function FiltersSidebar({ game, priceIndex, onPrice, inventory, onInventory, valorant, onValorant, advDefs, adv, onAdv, onClear, unavailable, items }: Props) {
  const set = (patch: Partial<InventoryFilters>) => onInventory({ ...inventory, ...patch });
  const brawl = game === 'brawl-stars';

  const pricePill = (i: number, toggle: boolean) => {
    const r = PRICE_RANGES[i];
    const active = i === priceIndex;
    return (
      <button
        key={r.label}
        type="button"
        onClick={() => onPrice(toggle && active ? 0 : i)}
        aria-pressed={active}
        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
          active ? 'border-zinc-400 bg-white/[0.07] text-white' : 'border-line bg-bg text-zinc-300 hover:border-zinc-500 hover:text-white'
        }`}
      >
        {r.label}
      </button>
    );
  };

  return (
    <aside className="w-full shrink-0 space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:w-72 lg:self-start lg:overflow-y-auto lg:pr-1" aria-label="Filtros">
      <div className="flex items-center justify-between px-1">
        <h2 className="font-display text-base font-bold uppercase tracking-wide">Filtros</h2>
        <button type="button" onClick={onClear} className="text-xs font-semibold text-zinc-400 transition hover:text-white">
          Limpar tudo
        </button>
      </div>

      {brawl && (
        <section className="rounded-2xl border border-line bg-card px-4 py-3.5" aria-label="Faixa de preço">
          <p className="mb-2.5 text-sm font-bold">Faixa de preço</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Atalhos de faixa de preço">
            {BRAWL_SHORTCUTS.map((label) => PRICE_RANGES.findIndex((r) => r.label === label)).filter((i) => i >= 0).map((i) => pricePill(i, true))}
          </div>
        </section>
      )}

      {game === 'valorant' && <EloRegionSection value={valorant} onChange={onValorant} />}

      {game === 'valorant' && (
        <Section title="Inventário" icon="🎯">
          <Toggle label="Com skins" checked={inventory.withSkins} onChange={(v) => set({ withSkins: v })} />
          <Toggle label="Com faca" checked={inventory.withKnife} onChange={(v) => set({ withKnife: v })} />

          <div>
            <label htmlFor="skin-query" className="mb-1.5 block text-xs font-semibold text-zinc-400">
              Skins específicas
            </label>
            <input
              id="skin-query"
              type="search"
              value={inventory.skinQuery}
              onChange={(e) => set({ skinQuery: e.target.value })}
              placeholder="Buscar skins..."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="min-skins" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                Skins
              </label>
              <input id="min-skins" type="number" min={0} inputMode="numeric" placeholder="0" value={inventory.minSkins} onChange={(e) => set({ minSkins: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="min-knives" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                Facas
              </label>
              <input id="min-knives" type="number" min={0} inputMode="numeric" placeholder="0" value={inventory.minKnives} onChange={(e) => set({ minKnives: e.target.value })} className={inputCls} />
            </div>
          </div>

          <div>
            <label htmlFor="min-vp" className="mb-1.5 block text-xs font-semibold text-zinc-400">
              VP gasto
            </label>
            <input id="min-vp" type="number" min={0} inputMode="numeric" placeholder="0" value={inventory.minVp} onChange={(e) => set({ minVp: e.target.value })} className={inputCls} />
          </div>

        </Section>
      )}

      {game === 'valorant' && <SecuritySection value={valorant} onChange={onValorant} />}

      {game !== 'valorant' && <AdvancedFilters game={game} defs={advDefs} values={adv} onChange={onAdv} items={items} />}

      {!brawl && (
        <Section title="Preço" icon="💲">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Faixa de preço">
            {PRICE_RANGES.map((_, i) => pricePill(i, false))}
          </div>
        </Section>
      )}
      {unavailable.length > 0 && (
        <p className="rounded-xl border border-line bg-card p-3 text-xs leading-relaxed text-zinc-400">
          Esta lista não traz o dado de {unavailable.join(', ')} das contas, então esse filtro não foi aplicado.
        </p>
      )}
    </aside>
  );
}
