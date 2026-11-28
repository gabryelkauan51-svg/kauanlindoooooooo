import { useEffect, useState, type FormEvent } from 'react';
import Spinner from '../Spinner';
import { useAuth } from '../../auth/AuthContext';
import { checkCoupon, couponReason, myCoupons, updateProfile, type MyCoupon } from '../../lib/db';
import { couponTone, fixedTone } from '../../lib/coupons';
import { copyText, formatBRL } from '../../lib/format';
import { gameInfo } from '../../lib/games';
import type { GameSlug } from '../../types';

const STATUS: Record<MyCoupon['status'], { label: string; cls: string }> = {
  available: { label: 'Disponível', cls: 'text-mint' },
  used: { label: 'Usado', cls: 'text-zinc-500' },
  expired: { label: 'Expirado', cls: 'text-zinc-500' },
  exhausted: { label: 'Esgotado', cls: 'text-zinc-500' },
  scheduled: { label: 'Em breve', cls: 'text-amber-300' },
};

const date = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-BR') : null);

function CouponCard({ c, active, onUse }: { c: MyCoupon; active: boolean; onUse: (code: string) => void }) {
  const tone = c.kind === 'fixed' ? fixedTone(c.amount_off, c.min_purchase) : couponTone(c.percent, c.source === 'reward' ? c.tier_color : null);
  const off = c.kind === 'fixed' ? formatBRL(c.amount_off ?? 0) : `${c.percent ?? 0}%`;
  const st = STATUS[c.status] ?? STATUS.available;
  const usable = c.status === 'available';
  const [copied, setCopied] = useState(false);
  return (
    <li
      className={`relative overflow-hidden rounded-card border bg-card p-4 ${usable ? '' : 'opacity-60'}`}
      style={{ borderColor: `${tone.color}40` }}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: tone.color }} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3 pl-2">
        <div className="min-w-0">
          <p className="text-2xl font-bold" style={{ color: tone.color }}>{off} <span className="text-sm font-semibold text-zinc-300">OFF</span></p>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">{c.name || (c.source === 'reward' ? `Recompensa ${c.tier_name ?? ''}` : 'Cupom de desconto')}</p>
          {c.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{c.description}</p>}
        </div>
        <span className={`shrink-0 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 pl-2 text-[11px] text-muted">
        {c.personal && <span>{c.source === 'reward' ? `Nível ${c.tier_name ?? ''}` : 'Pessoal'}</span>}
        {c.min_purchase ? <span>Mínimo {formatBRL(c.min_purchase)}</span> : null}
        {c.expires_at && <span>Válido até {date(c.expires_at)}</span>}
        {c.starts_at && c.status === 'scheduled' && <span>Começa em {date(c.starts_at)}</span>}
        {c.games && c.games.length > 0 && <span>Vale para {c.games.map((g) => gameInfo(g as GameSlug).label).join(', ')}</span>}
      </div>

      <div className="mt-3 flex items-center gap-2 pl-2">
        <code className="min-w-0 flex-1 truncate rounded-lg border border-dashed border-line bg-bg px-3 py-1.5 font-mono text-sm text-zinc-200">{c.code}</code>
        <button
          type="button"
          onClick={async () => { if (await copyText(c.code)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
        >
          {copied ? 'Copiado' : 'Copiar'}
        </button>
        {usable && (
          <button
            type="button"
            disabled={active}
            onClick={() => onUse(c.code)}
            className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-dark disabled:bg-field disabled:text-mint"
          >
            {active ? 'Ativo' : 'Usar'}
          </button>
        )}
      </div>
    </li>
  );
}

/** Cupons do cliente: ativar um código (à esquerda) e lista de públicos + pessoais (à direita). */
export default function CouponsTab() {
  const { profile, setProfile } = useAuth();
  const [list, setList] = useState<MyCoupon[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const activeCode = profile?.active_coupon?.toUpperCase() ?? null;

  const load = () => {
    setLoadError(null);
    myCoupons().then(setList).catch(() => {
      setList([]);
      setLoadError('Não foi possível carregar seus cupons agora.');
    });
  };
  useEffect(load, []);

  const activate = async (raw: string) => {
    if (!profile) return;
    const c = raw.trim().toUpperCase();
    if (!c) return;
    setBusy(true);
    setMsg(null);
    try {
      // Sem valor nem jogo: compra mínima e jogos são conferidos no checkout.
      const check = await checkCoupon(c, null, null);
      if (!check.ok) {
        setMsg({ ok: false, text: couponReason(check) });
        return;
      }
      await updateProfile(profile.id, { active_coupon: check.code ?? c });
      setProfile({ ...profile, active_coupon: check.code ?? c });
      setCode('');
      setMsg({ ok: true, text: `Cupom ${check.code ?? c} ativo. Ele aparece aplicado no checkout.` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const removeActive = async () => {
    if (!profile) return;
    await updateProfile(profile.id, { active_coupon: null }).catch(() => undefined);
    setProfile({ ...profile, active_coupon: null });
    setMsg(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    activate(code);
  };

  const personal = (list ?? []).filter((c) => c.personal);
  const publics = (list ?? []).filter((c) => !c.personal);

  return (
    <div className="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <section className="rounded-card border border-line bg-card p-5">
          <h2 className="text-base font-bold">Resgatar cupom</h2>
          <p className="mt-1 text-xs text-muted">O cupom ativo é aplicado no checkout. Cupons não se somam.</p>
          <form onSubmit={submit} className="mt-4 flex gap-2">
            <label htmlFor="cpn" className="sr-only">Código do cupom</label>
            <input
              id="cpn"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40))}
              placeholder="Digite o código"
              className="min-w-0 flex-1 rounded-lg border border-line bg-field px-3 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none"
            />
            <button type="submit" disabled={busy || !code.trim()} className="rounded-lg bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50">
              {busy ? <Spinner className="h-4 w-4" /> : 'Ativar'}
            </button>
          </form>
          {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-xs ${msg.ok ? 'text-mint' : 'text-red-300'}`}>{msg.text}</p>}

          {activeCode && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-mint/25 bg-mint/[0.06] px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[11px] text-muted">Cupom ativo</p>
                <p className="truncate font-mono text-sm font-semibold text-mint">{activeCode}</p>
              </div>
              <button type="button" onClick={removeActive} className="text-xs font-medium text-zinc-400 hover:text-white">Remover</button>
            </div>
          )}
        </section>

        <section className="rounded-card border border-line bg-card p-5 text-xs leading-relaxed text-muted">
          <p className="mb-2 text-sm font-semibold text-zinc-200">Cores dos cupons</p>
          <ul className="grid grid-cols-2 gap-1.5">
            {[['1–5%', 1], ['6–10%', 8], ['11–20%', 15], ['21–30%', 25], ['31–49%', 40], ['50–100%', 60]].map(([l, p]) => (
              <li key={l as string} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: couponTone(p as number).color }} />{l}</li>
            ))}
          </ul>
          <p className="mt-2">Cupons de recompensa usam a cor do nível.</p>
        </section>
      </div>

      <div className="min-w-0 space-y-6">
        {list === null ? (
          <p className="flex items-center gap-2 py-10 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando cupons…</p>
        ) : (
          <>
            {loadError && (
              <div role="alert" className="rounded-card border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                {loadError} <button type="button" onClick={load} className="ml-2 underline">Tentar de novo</button>
              </div>
            )}
            <section aria-labelledby="cp-mine">
              <h2 id="cp-mine" className="mb-3 flex items-center gap-2 text-base font-bold">
                Meus cupons <span className="rounded-full border border-line bg-card px-2 text-xs text-muted">{personal.length}</span>
              </h2>
              {personal.length === 0 ? (
                <p className="rounded-card border border-line bg-card p-5 text-sm text-muted">Você ainda não tem cupons pessoais. Eles aparecem aqui quando você resgata uma recompensa no Ranking.</p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">{personal.map((c) => <CouponCard key={c.id} c={c} active={activeCode === c.code.toUpperCase()} onUse={activate} />)}</ul>
              )}
            </section>
            <section aria-labelledby="cp-pub">
              <h2 id="cp-pub" className="mb-3 flex items-center gap-2 text-base font-bold">
                Cupons da loja <span className="rounded-full border border-line bg-card px-2 text-xs text-muted">{publics.length}</span>
              </h2>
              {publics.length === 0 ? (
                <p className="rounded-card border border-line bg-card p-5 text-sm text-muted">Nenhum cupom público disponível agora.</p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">{publics.map((c) => <CouponCard key={c.id} c={c} active={activeCode === c.code.toUpperCase()} onUse={activate} />)}</ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
