import { useEffect, useState } from 'react';
import Spinner from './Spinner';
import { useAuth } from '../auth/AuthContext';
import { claimReward, listTiers, myRanking, rankingTop10, type MyRanking, type RankRow, type RewardTier } from '../lib/db';
import { copyText, formatBRL } from '../lib/format';

interface Props {
  onLogin: () => void;
  onProfile: () => void;
  onCoupons: () => void;
}

const MEDAL = ['#EAB62F', '#B9BEC8', '#B98150'];

function Avatar({ url, name, size = 'h-10 w-10' }: { url: string | null; name: string; size?: string }) {
  return url ? (
    <img src={url} alt="" referrerPolicy="no-referrer" className={`${size} shrink-0 rounded-full border border-line object-cover`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-field text-sm font-bold text-zinc-400`}>{name.charAt(0).toUpperCase()}</span>
  );
}

/** Ranking global (Top 10 dos clientes que aceitaram aparecer) e recompensas por nível. */
export default function RankingPage({ onLogin, onProfile, onCoupons }: Props) {
  const { user } = useAuth();
  const [top, setTop] = useState<RankRow[] | null>(null);
  const [tiers, setTiers] = useState<RewardTier[]>([]);
  const [mine, setMine] = useState<MyRanking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimMsg, setClaimMsg] = useState<{ ok: boolean; text: string; code?: string } | null>(null);

  const load = () => {
    setError(null);
    Promise.all([rankingTop10(), listTiers()])
      .then(([t, l]) => { setTop(t); setTiers(l); })
      .catch(() => { setTop([]); setError('O ranking não está disponível agora.'); });
    if (user) myRanking().then(setMine);
  };
  useEffect(load, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const spent = mine?.spent ?? 0;
  const current = [...tiers].reverse().find((t) => spent >= t.threshold) ?? null;
  const next = tiers.find((t) => spent < t.threshold) ?? null;
  const prevThreshold = current?.threshold ?? 0;
  const progress = next ? Math.min(100, Math.max(0, ((spent - prevThreshold) / (next.threshold - prevThreshold)) * 100)) : 100;
  const claimed = new Set((mine?.claims ?? []).map((c) => c.tier_id));
  const rewardsOff = mine?.enabled === false;

  const claim = async (t: RewardTier) => {
    setClaiming(t.id);
    setClaimMsg(null);
    try {
      const r = await claimReward(t.id);
      setClaimMsg({ ok: true, text: `Cupom de ${r.percent}% gerado.`, code: r.code });
      myRanking().then(setMine);
    } catch (e) {
      setClaimMsg({ ok: false, text: (e as Error).message });
    } finally {
      setClaiming(null);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-10">
      <section className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-light">Ranking Kauan Store</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Top 10 clientes</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
          Quanto mais você compra, mais alto o seu nível e maior o cupom de recompensa. Só aparece no Top 10 quem ativa essa opção no perfil.
        </p>
      </section>

      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="rounded-card border border-line bg-card p-4 sm:p-5" aria-label="Top 10">
          {top === null ? (
            <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando ranking…</p>
          ) : error ? (
            <div className="py-12 text-center text-sm text-muted">{error} <button type="button" onClick={load} className="ml-2 underline">Tentar de novo</button></div>
          ) : top.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted">Ainda não há clientes públicos no ranking.</p>
          ) : (
            <ol className="divide-y divide-line/70">
              {top.map((r) => {
                const name = r.display_name || 'Cliente anônimo';
                const medal = MEDAL[r.pos - 1];
                return (
                  <li key={r.pos} className="flex items-center gap-3 py-3">
                    <span className="w-7 shrink-0 text-center text-sm font-bold tabular-nums" style={{ color: medal ?? '#969BA5' }}>{r.pos}º</span>
                    <Avatar url={r.avatar_url} name={name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{name}</p>
                      <p className="truncate text-xs text-muted">
                        {r.tier_name ? <span style={{ color: r.tier_color ?? undefined }}>{r.tier_name}</span> : 'Iniciante'}
                        {r.discord ? ` · ${r.discord}` : ''}
                      </p>
                    </div>
                    {r.spent !== null && <span className="shrink-0 text-sm font-semibold text-zinc-200">{formatBRL(r.spent)}</span>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-card border border-line bg-card p-5">
            <h2 className="text-base font-bold">Seu progresso</h2>
            {!user ? (
              <>
                <p className="mt-2 text-sm text-muted">Entre para ver seu nível e resgatar recompensas.</p>
                <button type="button" onClick={onLogin} className="mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark">Entrar</button>
              </>
            ) : !mine ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando…</p>
            ) : (
              <>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs text-muted">Nível atual</p>
                    <p className="text-lg font-bold" style={{ color: current?.color ?? '#969BA5' }}>{current?.name ?? 'Iniciante'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted">Posição</p>
                    <p className="text-lg font-bold text-white">{mine.position ? `${mine.position}º` : '—'}</p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted">Total em compras pagas: <strong className="text-zinc-200">{formatBRL(spent)}</strong></p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-field" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full" style={{ width: `${progress}%`, background: next?.color ?? current?.color ?? '#8965E8' }} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {next ? <>Faltam <strong className="text-zinc-200">{formatBRL(next.threshold - spent)}</strong> para {next.name}.</> : 'Você está no nível máximo.'}
                </p>
                {!mine.participating && (
                  <p className="mt-3 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
                    Você não aparece no Top 10. <button type="button" onClick={onProfile} className="font-semibold text-brand-light hover:underline">Ativar no perfil</button>
                  </p>
                )}
              </>
            )}
          </section>
          {claimMsg && (
            <div role={claimMsg.ok ? 'status' : 'alert'} className={`rounded-card border p-4 text-sm ${claimMsg.ok ? 'border-mint/25 bg-mint/[0.06] text-mint' : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>
              <p>{claimMsg.text}</p>
              {claimMsg.code && (
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 rounded-lg border border-dashed border-mint/30 bg-bg px-3 py-1.5 font-mono text-zinc-100">{claimMsg.code}</code>
                  <button type="button" onClick={() => copyText(claimMsg.code!)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-zinc-200">Copiar</button>
                </div>
              )}
              {claimMsg.ok && <button type="button" onClick={onCoupons} className="mt-2 text-xs font-semibold text-zinc-200 underline">Ver em Meus cupons</button>}
            </div>
          )}
        </aside>
      </div>

      <section className="mt-10" aria-labelledby="niveis">
        <h2 id="niveis" className="text-xl font-bold">Níveis e recompensas</h2>
        <p className="mt-1 text-sm text-muted">
          Ao alcançar um nível, resgate um cupom pessoal (uma vez por nível). Abaixo de {formatBRL(tiers[0]?.threshold ?? 50)} você é Iniciante.
          {rewardsOff && ' As recompensas estão pausadas no momento.'}
        </p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tiers.map((t) => {
            const reached = user && spent >= t.threshold;
            const done = claimed.has(t.id);
            return (
              <li key={t.id} className="relative overflow-hidden rounded-card border bg-card p-5" style={{ borderColor: `${t.color}45` }}>
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: t.color }} aria-hidden="true" />
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold" style={{ color: t.color }}>{t.name}</p>
                    <p className="text-xs text-muted">A partir de {formatBRL(t.threshold)} em compras</p>
                  </div>
                  <span className="rounded-lg px-2.5 py-1 text-sm font-bold" style={{ color: t.color, background: `${t.color}1A` }}>{t.percent}%</span>
                </div>
                <p className="mt-3 text-xs text-muted">
                  Cupom de {t.percent}%{t.coupon_valid_days ? `, válido por ${t.coupon_valid_days} dias` : ''}{t.coupon_min_purchase ? `, compra mínima de ${formatBRL(t.coupon_min_purchase)}` : ''}.
                </p>
                {user && (
                  <button
                    type="button"
                    disabled={!reached || done || claiming !== null || rewardsOff}
                    onClick={() => claim(t)}
                    className="mt-4 w-full rounded-xl border border-line py-2 text-sm font-semibold text-white transition enabled:hover:border-zinc-500 disabled:cursor-not-allowed disabled:text-zinc-500"
                    style={reached && !done && !rewardsOff ? { background: t.color, borderColor: t.color, color: '#0E0F12' } : undefined}
                  >
                    {claiming === t.id ? 'Gerando…' : done ? 'Resgatado' : reached ? 'Resgatar cupom' : 'Bloqueado'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
