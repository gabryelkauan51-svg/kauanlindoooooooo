import { useMemo, useState } from 'react';
import { Section, Segmented, Toggle, inputCls } from './FilterSection';
import RankEmblem from './RankEmblem';
import { groupLayout, rangeErrors, type AdvValues, type FilterDef } from '../lib/filters';
import type { Account, GameSlug } from '../types';

interface Props {
  game: GameSlug;
  defs: FilterDef[];
  values: AdvValues;
  onChange: (v: AdvValues) => void;
  /** Contas carregadas (montam opções como "Brawlers específicos"). */
  items: Account[];
}

const labelCls = 'mb-1.5 block text-xs font-medium text-muted';

function Control({ def, values, set, setMany, items, error }: {
  def: FilterDef; values: AdvValues; set: (k: string, v: string) => void; setMany: (p: AdvValues) => void; items: Account[]; error?: string;
}) {
  const id = `adv-${def.id}`;
  const options = useMemo(() => (def.optionsFrom ? def.optionsFrom(items) : def.options ?? []), [def, items]);

  if (def.kind === 'note') return <p className="rounded-lg border border-line bg-field px-3 py-2 text-[11px] leading-relaxed text-muted">{def.label}</p>;

  if (def.kind === 'presets') {
    const presets = def.presets ?? [];
    return (
      <div>
        {def.group !== 'quick' && <p className={labelCls}>{def.label}</p>}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={def.label}>
          {presets.map((p) => {
            const on = Object.entries(p.values).every(([k, v]) => (values[k] ?? '') === v) && Object.values(p.values).some((v) => v !== '');
            const isAny = Object.values(p.values).every((v) => v === '');
            const anyOn = isAny && Object.keys(p.values).every((k) => !values[k]);
            const active = on || anyOn;
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (on && !isAny) setMany(Object.fromEntries(Object.keys(p.values).map((k) => [k, ''])));
                  else setMany(p.values);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  active ? 'border-brand/50 bg-brand/15 text-white' : 'border-line bg-field text-zinc-300 hover:border-zinc-500'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (def.kind === 'elo') {
    return (
      <div>
        <p className={labelCls}>{def.label}</p>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={def.label}>
          {options.map((o) => {
            const on = (values[def.id] ?? '') === o.value;
            return (
              <button
                key={o.value || 'any'}
                type="button"
                aria-pressed={on}
                onClick={() => set(def.id, o.value)}
                className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-[11px] font-medium transition ${
                  on ? 'border-brand/50 bg-brand/15 text-white' : 'border-line bg-field text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                }`}
              >
                {o.icon ? (
                  <RankEmblem icon={o.icon} color={o.color ?? '#85858F'} label={o.label} size={26} />
                ) : (
                  <span className="flex h-[26px] w-[26px] items-center justify-center text-zinc-500" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="6" height="6" rx="1.5" /><rect x="14" y="4" width="6" height="6" rx="1.5" /><rect x="4" y="14" width="6" height="6" rx="1.5" /><rect x="14" y="14" width="6" height="6" rx="1.5" /></svg>
                  </span>
                )}
                <span className="truncate">{o.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (def.kind === 'range') {
    return (
      <div>
        <p className={labelCls}>{def.label}</p>
        <div className="grid grid-cols-2 gap-2">
          <input aria-label={`${def.label}, mínimo`} type="number" min={0} inputMode="numeric" placeholder="Mín." value={values[`${def.id}:min`] ?? ''} onChange={(e) => set(`${def.id}:min`, e.target.value)} className={inputCls} />
          <input aria-label={`${def.label}, máximo`} type="number" min={0} inputMode="numeric" placeholder="Máx." value={values[`${def.id}:max`] ?? ''} onChange={(e) => set(`${def.id}:max`, e.target.value)} className={inputCls} />
        </div>
        {error && <p role="alert" className="mt-1 text-[11px] text-red-300">{error}</p>}
      </div>
    );
  }
  if (def.kind === 'min') {
    return (
      <div>
        <label htmlFor={id} className={labelCls}>{def.label}</label>
        <input id={id} type="number" min={0} inputMode="numeric" placeholder="Mín." value={values[def.id] ?? ''} onChange={(e) => set(def.id, e.target.value)} className={inputCls} />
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
        options={[{ value: '', label: def.anyLabel ?? 'Todos' }, { value: 'yes', label: yes }, { value: 'no', label: no }]}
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

/** Filtros por jogo (todos menos VALORANT, que tem blocos próprios), com "Mais/Menos filtros". */
export default function AdvancedFilters({ game, defs, values, onChange, items }: Props) {
  const [more, setMore] = useState(false);
  if (defs.length === 0) return null;
  const set = (k: string, v: string) => onChange({ ...values, [k]: v });
  const setMany = (p: AdvValues) => onChange({ ...values, ...p });
  const errors = rangeErrors(defs, values);
  const layout = groupLayout(game);
  const hasAdvanced = layout.some((l) => l.advanced && defs.some((d) => d.group === l.group));

  return (
    <>
      {layout.map(({ group, title, icon, advanced }) => {
        if (advanced && !more) return null;
        const list = defs.filter((d) => d.group === group);
        if (list.length === 0) return null;
        const grid = (d: FilterDef) => d.kind === 'min' || d.kind === 'date';
        const mins = list.filter(grid);
        const rest = list.filter((d) => !grid(d));
        const activeCount = new Set(Object.entries(values).filter(([k, v]) => v && list.some((d) => k.split(':')[0] === d.id || (d.presets ?? []).some((p) => k in p.values))).map(([k]) => k.split(':')[0])).size;
        return (
          <Section key={group} title={title} icon={icon} badge={activeCount || undefined}>
            {rest.filter((d) => d.kind === 'presets' || d.kind === 'note').map((d) => <Control key={d.id} def={d} values={values} set={set} setMany={setMany} items={items} />)}
            {mins.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {mins.map((d) => <Control key={d.id} def={d} values={values} set={set} setMany={setMany} items={items} />)}
              </div>
            )}
            {rest.filter((d) => d.kind !== 'presets' && d.kind !== 'note').map((d) => <Control key={d.id} def={d} values={values} set={set} setMany={setMany} items={items} error={errors[d.id]} />)}
          </Section>
        );
      })}
      {hasAdvanced && (
        <button
          type="button"
          onClick={() => setMore(!more)}
          aria-expanded={more}
          className="w-full rounded-xl border border-dashed border-line py-2.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
        >
          {more ? 'Menos filtros' : 'Mais filtros'}
        </button>
      )}
    </>
  );
}
