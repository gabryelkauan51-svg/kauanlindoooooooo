import { useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Modal from '../Modal';
import { ApiError, createDeposit } from '../../lib/api';
import { copyText, formatBRL, parsePrice } from '../../lib/format';

export const MIN_DEPOSIT = 5;
const SHORTCUTS = [5, 10, 25, 50, 100, 200];

export default function DepositModal({ balance, onClose }: { balance: number; onClose: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pix, setPix] = useState<{ copyPaste?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const amount = parsePrice(value);
  const valid = amount !== null && amount >= MIN_DEPOSIT;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || amount === null) {
      setError(`O valor mínimo é ${formatBRL(MIN_DEPOSIT)}.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setPix(await createDeposit(Math.round(amount * 100) / 100));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível gerar o depósito agora.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} label="Adicionar saldo">
      <div className="space-y-5 p-6">
        <h2 className="pr-10 text-xl font-bold">Adicionar saldo</h2>

        <div className="rounded-xl border border-line bg-bg p-4">
          <p className="text-xs text-zinc-500">Saldo disponível</p>
          <p className="mt-0.5 text-2xl font-bold">{formatBRL(balance)}</p>
          <p className="mt-1 text-xs text-zinc-500">Depósito mínimo de {formatBRL(MIN_DEPOSIT)} via Pix.</p>
        </div>

        {pix?.copyPaste ? (
          <div className="space-y-3">
            <div className="mx-auto w-fit rounded-xl bg-white p-3">
              <QRCodeSVG value={pix.copyPaste} size={200} />
            </div>
            <p className="max-h-20 overflow-y-auto break-all rounded-lg border border-line bg-bg p-3 font-mono text-xs text-zinc-400">{pix.copyPaste}</p>
            <button
              type="button"
              onClick={async () => {
                if (pix.copyPaste && (await copyText(pix.copyPaste))) {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }
              }}
              className="w-full rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg"
            >
              {copied ? 'Código copiado' : 'Copiar código Pix'}
            </button>
            <p className="text-center text-xs text-zinc-500">O saldo entra na carteira assim que o Pix for confirmado.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold text-zinc-400">Valores rápidos</p>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Valores rápidos">
                {SHORTCUTS.map((v) => {
                  const on = amount === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setValue(String(v));
                        setError(null);
                      }}
                      className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${on ? 'border-zinc-400 bg-white/[0.07] text-white' : 'border-line bg-bg text-zinc-300 hover:border-zinc-500 hover:text-white'}`}
                    >
                      R$ {v}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="dep" className="mb-1.5 block text-xs font-semibold text-zinc-400">Outro valor</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500">R$</span>
                <input
                  id="dep"
                  inputMode="decimal"
                  placeholder="mínimo R$ 5"
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value.replace(/[^\d.,]/g, ''));
                    setError(null);
                  }}
                  className="w-full rounded-lg border border-line bg-bg py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>
              {value && !valid && <p className="mt-1.5 text-xs text-amber-300">O valor mínimo é {formatBRL(MIN_DEPOSIT)}.</p>}
            </div>

            {error && <p role="alert" className="rounded-lg border border-line bg-bg p-3 text-sm text-zinc-300">{error}</p>}

            <button
              type="submit"
              disabled={busy || !valid}
              className="w-full rounded-xl bg-pix px-5 py-3 text-sm font-semibold text-white transition hover:bg-pix-dark disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              {busy ? 'Gerando Pix…' : `+ Continuar${valid && amount !== null ? ` · ${formatBRL(amount)}` : ''}`}
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
}
