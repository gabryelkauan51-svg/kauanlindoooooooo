import { useState } from 'react';
import DepositModal, { MIN_DEPOSIT } from './DepositModal';
import { formatBRL } from '../../lib/format';
import type { DbProfile } from '../../types';

/** Saldo real da carteira (profiles.wallet_balance) + botão de depósito. */
export default function WalletCard({ profile }: { profile: DbProfile | null }) {
  const [deposit, setDeposit] = useState(false);
  const balance = typeof profile?.wallet_balance === 'number' && Number.isFinite(profile.wallet_balance) ? profile.wallet_balance : 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-card p-5">
        <div>
          <p className="text-sm text-zinc-400">Saldo disponível</p>
          <p className="mt-1 text-3xl font-bold sm:text-4xl">{profile ? formatBRL(balance) : '—'}</p>
          <p className="mt-1 text-xs text-zinc-500">Depósito mínimo de {formatBRL(MIN_DEPOSIT)} via Pix.</p>
        </div>
        <button
          type="button"
          onClick={() => setDeposit(true)}
          disabled={!profile}
          className="rounded-xl bg-pix px-5 py-3 text-sm font-semibold text-white transition hover:bg-pix-dark disabled:opacity-50"
        >
          + Adicionar saldo
        </button>
      </div>
      {deposit && <DepositModal balance={balance} onClose={() => setDeposit(false)} />}
    </>
  );
}
