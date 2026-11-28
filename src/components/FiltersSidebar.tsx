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
  /** No celular: fecha o painel e mostra as contas. */
  onDone?: () => void;
  /** Quantas contas o resultado tem agora (para o botão "Ver contas"). */
  resultCount?: number;
}

/** Atalhos de faixa de preço do Brawl Stars (índices em PRICE_RANGES). */
const BRAWL_SHORTCUTS = ['R$ 200–500', 'R$ 500–1 mil', 'R$ 1–2,5 mil', 'R$ 2,5–5 mil'];

export default function FiltersSidebar({ game, priceIndex, onPrice, inventory, onInventory, valorant, onValorant, advDefs, adv, onAdv, onClear, unavailable, items, onDone, resultCount }: Props) {
  const set = (patch: Partial<InventoryFilters>) => onInventory({ ...inventory, ...patch });
  const brawl = game === 'brawl-stars';
  // Jogos com campo próprio de preço mínimo/máximo (ex.: Roblox) não repetem as faixas.
  const ownPrice = advDefs.some((d) => d.id === 'price');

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
          active ? 'border-brand/50 bg-brand/15 text-white' : 'border-line bg-field text-zinc-300 hover:border-zinc-500 hover:text-white'
        }`}
      >
        {r.label}
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <div className={`items-center justify-between px-1 ${onDone ? 'hidden' : 'flex'}`}>
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-300">Filtros</h2>
        <button type="button" onClick={onClear} className="text-xs font-semibold text-zinc-400 transition hover:text-white">
          Limpar tudo
        </button>
      </div>

      {brawl && (
        <section className="rounded-card border border-line bg-card px-4 py-3.5" aria-label="Faixa de preço">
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

      {!brawl && !ownPrice && (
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
      <div className="sticky bottom-0 flex gap-2 bg-bg/95 pb-1 pt-2 backdrop-blur lg:static lg:bg-transparent lg:p-0">
        <button type="button" onClick={onClear} className="flex-1 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white">
          Limpar filtros
        </button>
        {onDone && (
          <button type="button" onClick={onDone} className="flex-[1.4] rounded-xl bg-brand px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark">
            Ver contas{typeof resultCount === 'number' ? ` (${resultCount.toLocaleString('pt-BR')})` : ''} →
          </button>
        )}
      </div>
    </div>
  );
}
