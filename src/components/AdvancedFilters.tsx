import { useMemo } from 'react';
import { Section, Segmented, Toggle, inputCls } from './FilterSection';
import { groupLayout, type AdvValues, type FilterDef } from '../lib/filters';
import type { Account, GameSlug } from '../types';

interface Props {
  game: GameSlug;
  defs: FilterDef[];
  values: AdvValues;
  onChange: (v: AdvValues) => void;
  /** Contas carregadas (usadas para montar opções como "Brawlers específicos"). */
  items: Account[];
}

const labelCls = 'mb-1.5 block text-xs font-semibold text-zinc-400';

function Control({ def, values, set, items }: { def: FilterDef; values: AdvValues; set: (k: string, v: string) => void; items: Account[] }) {
  const id = `adv-${def.id}`;
  const options = useMemo(() => (def.optionsFrom ? def.optionsFrom(items) : def.options ?? []), [def, items]);

  if (def.kind === 'range') {
    return (
      <div>
        <p className={labelCls}>{def.label}</p>
        <div className="grid grid-cols-2 gap-2">
          <input aria-label={`${def.label}, mínimo`} type="number" min={0} inputMode="numeric" placeholder="Mín." value={values[`${def.id}:min`] ?? ''} onChange={(e) => set(`${def.id}:min`, e.target.value)} className={inputCls} />
          <input aria-label={`${def.label}, máximo`} type="number" min={0} inputMode="numeric" placeholder="Máx." value={values[`${def.id}:max`] ?? ''} onChange={(e) => set(`${def.id}:max`, e.target.value)} className={inputCls} />
        </div>
      </div>
    );
  }
  if (def.kind === 'min') {
    return (
      <div>
        <label htmlFor={id} className={labelCls}>{def.label}</label>
        <input id={id} type="number" min={0} inputMode="numeric" placeholder="0" value={values[def.id] ?? ''} onChange={(e) => set(def.id, e.target.value)} className={inputCls} />
      </div>
    );
  }
  if (def.kind === 'date') {
    return (
      <div>
        <label htmlFor={id} className={labelCls}>{def.label}</label>
        <input id={id} type="date" value={values[def.id] ?? ''} onChange={(e) => set(def.id, e.target.value)} className={`${inputCls} [color-scheme:dark]`} />
      </div>
    );
  }
  if (def.kind === 'select') {
    return (
      <div>
        <label htmlFor={id} className={labelCls}>{def.label}</label>
        <select id={id} value={values[def.id] ?? ''} onChange={(e) => set(def.id, e.target.value)} className={inputCls}>
          {options.map((o) => (
            <option key={o.value || 'any'} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
    );
  }
  if (def.kind === 'tri') {
    const [yes, no] = def.triLabels ?? ['Sim', 'Não'];
    return (
      <Segmented
        label={def.label}
        value={values[def.id] ?? ''}
        onChange={(v) => set(def.id, v)}
        options={[{ value: '', label: 'Todos' }, { value: 'yes', label: yes }, { value: 'no', label: no }]}
      />
    );
  }
  if (def.kind === 'toggle') {
    return <Toggle label={def.label} checked={values[def.id] === 'yes'} onChange={(on) => set(def.id, on ? 'yes' : '')} />;
  }
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{def.label}</label>
      <input id={id} type="search" placeholder={def.placeholder ?? 'Buscar'} value={values[def.id] ?? ''} onChange={(e) => set(def.id, e.target.value)} className={inputCls} />
    </div>
  );
}

/** Filtros avançados dos jogos que não são Valorant (cada jogo tem os seus). */
export default function AdvancedFilters({ game, defs, values, onChange, items }: Props) {
  if (defs.length === 0) return null;
  const set = (k: string, v: string) => onChange({ ...values, [k]: v });

  // Campos numéricos ficam lado a lado (2 colunas) para a barra não ficar comprida.
  return (
    <>
      {groupLayout(game).map(({ group, title, icon }) => {
        const list = defs.filter((d) => d.group === group);
        if (list.length === 0) return null;
        const grid = (d: FilterDef) => d.kind === 'min' || d.kind === 'date';
        const mins = list.filter(grid);
        const rest = list.filter((d) => !grid(d));
        return (
          <Section key={group} title={title} icon={icon}>
            {mins.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {mins.map((d) => <Control key={d.id} def={d} values={values} set={set} items={items} />)}
              </div>
            )}
            {rest.map((d) => <Control key={d.id} def={d} values={values} set={set} items={items} />)}
          </Section>
        );
      })}
    </>
  );
}
