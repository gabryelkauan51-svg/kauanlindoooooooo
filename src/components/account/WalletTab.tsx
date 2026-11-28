import { useCallback, useEffect, useState } from 'react';
import WalletCard from './WalletCard';
import Spinner from '../Spinner';
import { listWalletTx } from '../../lib/db';
import { formatBRL } from '../../lib/format';
import { orderTotals } from '../../lib/orders';
import type { DbOrder, DbProfile, WalletTx } from '../../types';

interface Props {
  profile: DbProfile | null;
  orders: DbOrder[];
  refreshKey: number;
}

/**
 * Descrição mostrada ao cliente. Ajustes manuais do dono podem ter anotações internas,
 * então aparecem só como "Ajuste de saldo".
 */
function describe(t: WalletTx): string {
  const desc = (t.description ?? '').trim();
  switch (t.kind) {
    case 'deposit':
      return 'Depósito via Pix';
    case 'purchase':
      return desc ? `Compra · ${desc}` : 'Compra';
    case 'refund':
      return desc || 'Estorno';
    case 'adjust':
      return 'Ajuste de saldo';
    default:
      return t.amount >= 0 ? 'Crédito' : 'Débito';
  }
}

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
};

function Arrow({ up }: { up: boolean }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${up ? 'border-mint/30 bg-mint/10 text-mint' : 'border-line bg-bg text-zinc-400'}`} aria-hidden="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        {up ? <path d="M12 19V5M6 11l6-6 6 6" /> : <path d="M12 5v14M6 13l6 6 6-6" />}
      </svg>
    </span>
  );
}

export default function WalletTab({ profile, orders, refreshKey }: Props) {
  const [tx, setTx] = useState<WalletTx[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const totals = orderTotals(orders);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    listWalletTx()
      .then((list) => setTx(list.filter((t) => Number.isFinite(t.amount))))
      .catch((e: Error) => setError(e.message || 'Não foi possível carregar as movimentações.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load, refreshKey]);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <WalletCard profile={profile} />
        <ul className="grid grid-cols-3 gap-3 lg:grid-cols-1" aria-label="Resumo">
          {[
            ['Compras', String(totals.count)],
            ['Entregues', String(totals.delivered)],
            ['Total investido', formatBRL(totals.invested)],
          ].map(([k, v]) => (
            <li key={k} className="rounded-xl border border-line bg-card px-4 py-3">
              <p className="text-xs text-zinc-500">{k}</p>
              <p className="truncate text-lg font-bold">{v}</p>
            </li>
          ))}
        </ul>
      </div>

      <section aria-labelledby="mov-title">
        <div className="mb-2 flex items-center justify-between">
          <h3 id="mov-title" className="text-sm font-bold">Histórico</h3>
          {!loading && !error && <span className="text-xs text-zinc-500">{tx.length} {tx.length === 1 ? 'movimentação' : 'movimentações'}</span>}
        </div>

        {loading ? (
          <p className="flex items-center gap-2 rounded-xl border border-line bg-card p-5 text-sm text-zinc-400">
            <Spinner className="h-4 w-4" /> Carregando movimentações…
          </p>
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-5 text-sm text-zinc-300">
            {error}
            <button type="button" onClick={load} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500">
              Tentar de novo
            </button>
          </div>
        ) : tx.length === 0 ? (
          <p className="rounded-xl border border-line bg-card p-5 text-sm text-zinc-500">Nenhuma movimentação ainda.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {tx.map((t) => {
              const up = t.amount >= 0;
              return (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="flex min-w-0 items-center gap-3">
                    <Arrow up={up} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{describe(t)}</span>
                      <span className="block text-xs text-zinc-500">
                        {fmtDate(t.created_at)} · <span className="font-mono">#{String(t.id).slice(0, 8).toUpperCase()}</span> · <span className="text-mint">Concluída</span>
                      </span>
                    </span>
                  </span>
                  <span className={`shrink-0 font-bold ${up ? 'text-mint' : 'text-zinc-200'}`}>
                    {up ? '+' : '-'}
                    {formatBRL(Math.abs(t.amount))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
