import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import Spinner from './Spinner';
import { Toggle } from './FilterSection';
import { adminAction } from '../lib/api';
import { adminRpc, adminSelect, adminUpdateTier, adminUpsertCoupon, listTiers, type RewardTier } from '../lib/db';
import { copyText, formatBRL } from '../lib/format';
import { GAMES, gameInfo } from '../lib/games';
import type { GameSlug } from '../types';

/*
 * Painel do dono. Toda leitura/escrita passa por RPC com is_store_owner() ou RLS de dono,
 * e as ações sensíveis (estorno, fila do fornecedor) pela Edge Function admin-actions,
 * que confere o dono no servidor. Esconder esta página não é a proteção — o servidor é.
 */

type Tab = 'overview' | 'pricing' | 'queue' | 'coupons' | 'rewards' | 'audit';
const TABS: [Tab, string][] = [
  ['overview', 'Visão geral'], ['pricing', 'Preço e margem'], ['queue', 'Fila da carteira'],
  ['coupons', 'Cupons'], ['rewards', 'Recompensas'], ['audit', 'Auditoria'],
];

const input = 'w-full rounded-lg border border-line bg-field px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none';
const fmt = (d: string | null | undefined) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const n2 = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

function Card({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-card p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Err({ text }: { text: string | null }) {
  return text ? <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{text}</p> : null;
}

/* ------------------------------ Visão geral ------------------------------ */

function Overview() {
  const [d, setD] = useState<Record<string, number> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { adminRpc<Record<string, number>>('admin_overview').then(setD).catch((e: Error) => setErr(e.message)); }, []);
  if (err) return <Err text={err} />;
  if (!d) return <p className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando…</p>;
  const fee = Number(d.fee_percent ?? 0);
  const revWithCost = Number(d.revenue_with_cost ?? 0);
  const profit = revWithCost * (1 - fee / 100) - Number(d.cost_known ?? 0);
  const tiles: [string, string, string?][] = [
    ['Faturamento (pagos/entregues)', formatBRL(Number(d.revenue ?? 0))],
    ['Lucro estimado', formatBRL(profit), `Só pedidos com custo registrado (${d.orders_with_cost ?? 0}). Taxa de ${fee}% descontada.`],
    ['Descontos concedidos', formatBRL(Number(d.discounts ?? 0))],
    ['Pedidos', String(d.orders_total ?? 0)],
    ['Aguardando pagamento', String(d.orders_pending ?? 0)],
    ['Pagos (entregando)', String(d.orders_paid ?? 0)],
    ['Entregues', String(d.orders_delivered ?? 0)],
    ['Expirados/falhos', String(d.orders_failed ?? 0)],
    ['Saldo aguardando fornecedor', String(d.wallet_awaiting_supplier ?? 0), 'Compras com saldo: pague o Pix do fornecedor na Fila da carteira.'],
    ['Erros do fornecedor', String(d.supplier_errors ?? 0)],
  ];
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tiles.map(([k, v, hint]) => (
        <li key={k} className="rounded-card border border-line bg-card p-4">
          <p className="text-xs text-muted">{k}</p>
          <p className="mt-1 text-xl font-bold">{v}</p>
          {hint && <p className="mt-1 text-[11px] text-zinc-600">{hint}</p>}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------ Preço e margem ------------------------------ */

function Pricing() {
  const [s, setS] = useState<Record<string, unknown> | null>(null);
  const [margin, setMargin] = useState('');
  const [steam, setSteam] = useState('');
  const [fee, setFee] = useState('0');
  const [below, setBelow] = useState(false);
  const [rewards, setRewards] = useState(true);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cost, setCost] = useState('100');

  const load = () => {
    adminRpc<Record<string, unknown>>('admin_get_settings').then((x) => {
      setS(x);
      setMargin(x?.margin_percent === null || x?.margin_percent === undefined ? '' : String(x.margin_percent));
      setSteam(x?.steam_margin_percent === null || x?.steam_margin_percent === undefined ? '' : String(x.steam_margin_percent));
      setFee(String(x?.fee_percent ?? 0));
      setBelow(x?.allow_below_cost === true);
      setRewards(x?.rewards_enabled !== false);
    }).catch((e: Error) => setMsg({ ok: false, t: e.message }));
    adminSelect<Record<string, unknown>>('margin_history', 30).then(setHistory).catch(() => undefined);
  };
  useEffect(load, []);

  const m = n2(margin);
  const f = n2(fee) ?? 0;
  const c = Math.max(0, Number(cost) || 0);
  const price = m === null ? null : Math.round(c * (1 + m / 100) * 100) / 100;
  const realMargin = price && price > 0 ? ((price - c) / price) * 100 : null;
  const net = price === null ? null : price * (1 - f / 100) - c;
  const invalid = (v: number | null) => v !== null && (!Number.isFinite(v) || v < 0 || v > 500);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (invalid(m) || invalid(n2(steam)) || f < 0 || f > 50) return setMsg({ ok: false, t: 'Margem entre 0 e 500% e taxa entre 0 e 50%.' });
    if (!confirm) return setConfirm(true);
    setBusy(true);
    setMsg(null);
    try {
      await adminRpc('admin_set_settings', { p_margin: m, p_steam_margin: n2(steam), p_fee: f, p_allow_below_cost: below, p_rewards_enabled: rewards });
      setMsg({ ok: true, t: 'Configuração salva. Vale para novos preços em até 1 minuto; pedidos já criados não mudam.' });
      setConfirm(false);
      load();
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (!s && !msg) return <p className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando…</p>;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form onSubmit={save} className="space-y-5">
        <Card title="Margem de revenda">
          <div className="mb-4 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3 text-xs leading-relaxed text-amber-100">
            Como o preço é calculado hoje (conferido no código): <strong>preço = custo × (1 + margem ÷ 100)</strong>. É um <strong>acréscimo sobre o custo</strong> (markup), não a margem sobre o preço de venda.
            Ex.: 70% sobre R$ 100 dá R$ 170, e o lucro (R$ 70) é 41% do preço. A fórmula não foi alterada.
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mg" className="mb-1.5 block text-xs font-medium text-muted">Acréscimo geral (%)</label>
              <input id="mg" type="number" step="0.01" min={0} max={500} value={margin} onChange={(e) => { setMargin(e.target.value); setConfirm(false); }} placeholder="Vazio = valor do servidor" className={input} />
              <p className="mt-1 text-[11px] text-zinc-600">Vazio: usa o secret LEGAS_MARGIN_PERCENT, como antes.</p>
            </div>
            <div>
              <label htmlFor="mgs" className="mb-1.5 block text-xs font-medium text-muted">Acréscimo Steam (%)</label>
              <input id="mgs" type="number" step="0.01" min={0} max={500} value={steam} onChange={(e) => { setSteam(e.target.value); setConfirm(false); }} placeholder="Vazio = STEAM_MARGIN_PERCENT" className={input} />
            </div>
            <div>
              <label htmlFor="fee" className="mb-1.5 block text-xs font-medium text-muted">Taxa de pagamento (%)</label>
              <input id="fee" type="number" step="0.01" min={0} max={50} value={fee} onChange={(e) => setFee(e.target.value)} className={input} />
              <p className="mt-1 text-[11px] text-zinc-600">Só para estimar o lucro. Não muda o preço.</p>
            </div>
          </div>
          <div className="mt-5 space-y-4">
            <Toggle label="Permitir venda abaixo do custo" hint="Desligado, a compra com saldo é recusada se o valor final (com cupom) ficar abaixo do custo." checked={below} onChange={(v) => { setBelow(v); setConfirm(false); }} />
            <Toggle label="Recompensas do ranking ativas" checked={rewards} onChange={(v) => { setRewards(v); setConfirm(false); }} />
          </div>
        </Card>
        <Err text={msg && !msg.ok ? msg.t : null} />
        {msg?.ok && <p role="status" className="rounded-lg border border-mint/25 bg-mint/[0.06] px-3 py-2 text-sm text-mint">{msg.t}</p>}
        <button type="submit" disabled={busy} className={`w-full rounded-xl px-5 py-3 text-sm font-semibold text-white transition disabled:opacity-60 ${confirm ? 'bg-amber-600 hover:bg-amber-500' : 'bg-brand hover:bg-brand-dark'}`}>
          {busy ? 'Salvando…' : confirm ? 'Confirmar alteração de preços' : 'Salvar'}
        </button>
      </form>

      <div className="space-y-5">
        <Card title="Prévia">
          <label htmlFor="cst" className="mb-1.5 block text-xs font-medium text-muted">Custo do fornecedor (R$)</label>
          <input id="cst" type="number" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} className={input} />
          {m === null ? (
            <p className="mt-3 text-sm text-muted">Sem valor no painel: o preço segue o secret do servidor.</p>
          ) : (
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Preço de venda</dt><dd className="font-semibold">{formatBRL(price)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Margem sobre o preço</dt><dd className="font-semibold">{realMargin === null ? '—' : `${realMargin.toFixed(1)}%`}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Lucro após taxa</dt><dd className={`font-semibold ${net !== null && net < 0 ? 'text-red-300' : 'text-mint'}`}>{formatBRL(net)}</dd></div>
            </dl>
          )}
        </Card>
        <Card title="Histórico">
          {history.length === 0 ? <p className="text-sm text-muted">Nenhuma alteração registrada.</p> : (
            <ul className="space-y-2 text-xs">
              {history.map((h) => (
                <li key={String(h.id)} className="flex justify-between gap-2 border-b border-line/60 pb-2">
                  <span className="text-muted">{h.field === 'steam_margin_percent' ? 'Steam' : 'Geral'}: {String(h.old_value ?? 'servidor')} → {String(h.new_value ?? 'servidor')}%</span>
                  <span className="text-zinc-600">{fmt(h.changed_at as string)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------ Fila da carteira ------------------------------ */

interface QueueRow {
  id: string; title: string | null; game: GameSlug; final_price: number | null; cost_price: number | null; created_at: string;
  supplier_status: string | null; last_error: string | null; supplier_order_id: string | null; supplier_pix: string | null; supplier_amount: number | null; supplier_expires_at: string | null;
}

function Queue() {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const load = () => {
    setErr(null);
    adminAction<{ orders: QueueRow[] }>('wallet_queue').then((r) => setRows(r.orders ?? [])).catch((e: Error) => { setRows([]); setErr(e.message); });
  };
  useEffect(load, []);

  const refund = async (id: string) => {
    setBusy(id);
    try {
      await adminAction('refund', { orderId: id });
      setAsk(null);
      load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Compras com saldo aguardando o fornecedor" right={<button type="button" onClick={load} className="text-xs font-semibold text-zinc-400 hover:text-white">Atualizar</button>}>
      <p className="mb-4 text-xs leading-relaxed text-muted">
        O cliente já pagou com saldo. Para entregar, pague o Pix do fornecedor abaixo (a loja não paga o fornecedor sozinha). Se a conta não puder ser entregue, estorne: o saldo volta para o cliente e o cupom é liberado.
      </p>
      <Err text={err} />
      {rows === null ? <p className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando…</p> : rows.length === 0 ? (
        <p className="text-sm text-muted">Nada na fila.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((o) => (
            <li key={o.id} className="rounded-xl border border-line bg-bg p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-muted">{gameInfo(o.game).label} · {fmt(o.created_at)} · {o.id.slice(0, 8).toUpperCase()}</p>
                  <p className="truncate text-sm font-semibold">{o.title ?? 'Conta'}</p>
                  <p className="text-xs text-muted">Cliente pagou {formatBRL(o.final_price)} · custo {formatBRL(o.cost_price)} · fornecedor {o.supplier_amount !== null ? formatBRL(o.supplier_amount) : '—'}</p>
                  {o.last_error && <p className="mt-1 text-xs text-amber-300">Erro: {o.last_error}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {o.supplier_pix && <button type="button" onClick={() => copyText(o.supplier_pix!)} className="rounded-lg bg-pix px-3 py-1.5 text-xs font-semibold text-white">Copiar Pix do fornecedor</button>}
                  {ask === o.id ? (
                    <>
                      <button type="button" disabled={busy === o.id} onClick={() => refund(o.id)} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{busy === o.id ? 'Estornando…' : 'Confirmar estorno'}</button>
                      <button type="button" onClick={() => setAsk(null)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-zinc-300">Cancelar</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setAsk(o.id)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:border-zinc-500">Estornar</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------ Cupons ------------------------------ */

interface CouponRow {
  id: string; code: string; name: string | null; description: string | null; kind: 'percent' | 'fixed' | null; percent: number | null; amount_off: number | null;
  min_purchase: number | null; max_uses: number | null; uses: number | null; starts_at: string | null; expires_at: string | null; active: boolean;
  is_public: boolean | null; owner_user_id: string | null; source: string | null; archived: boolean | null; games: string[] | null; created_at: string;
}
const EMPTY = { code: '', name: '', description: '', kind: 'percent', percent: '10', amount_off: '', min_purchase: '', max_uses: '', starts_at: '', expires_at: '', is_public: true, games: [] as string[] };

function Coupons() {
  const [list, setList] = useState<CouponRow[] | null>(null);
  const [stats, setStats] = useState<Map<string, { redemptions: number; total_discount: number; sales: number }>>(new Map());
  const [form, setForm] = useState(EMPTY);
  const [err, setErr] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const load = () => {
    adminSelect<CouponRow>('coupons', 300).then(setList).catch((e: Error) => { setList([]); setErr(e.message); });
    adminRpc<any[]>('admin_coupon_stats').then((r) => setStats(new Map((r ?? []).map((x) => [x.coupon_id, { redemptions: Number(x.redemptions), total_discount: Number(x.total_discount), sales: Number(x.sales) }])))).catch(() => undefined);
  };
  useEffect(load, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return setErr('Código: 3 a 40 letras, números, - ou _.');
    const pct = Math.round(Number(form.percent));
    const off = Number(form.amount_off);
    if (form.kind === 'percent' && !(pct >= 1 && pct <= 99)) return setErr('Percentual entre 1 e 99.');
    if (form.kind === 'fixed' && !(off > 0)) return setErr('Informe o valor do desconto.');
    if (form.starts_at && form.expires_at && form.starts_at >= form.expires_at) return setErr('O fim precisa ser depois do início.');
    try {
      await adminUpsertCoupon({
        code, name: form.name.trim() || null, description: form.description.trim() || null, kind: form.kind,
        percent: form.kind === 'percent' ? pct : null, amount_off: form.kind === 'fixed' ? off : null,
        min_purchase: n2(form.min_purchase), max_uses: n2(form.max_uses), active: true, is_public: form.is_public,
        starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        games: form.games.length ? form.games : null,
      });
      setForm(EMPTY);
      load();
    } catch (er) {
      setErr((er as Error).message.includes('duplicate') ? 'Já existe um cupom com esse código.' : (er as Error).message);
    }
  };

  const patch = async (id: string, p: Partial<CouponRow>) => {
    try { await adminUpsertCoupon({ id, ...p }); load(); } catch (e) { setErr((e as Error).message); }
  };

  const shown = useMemo(() => (list ?? []).filter((c) => (showArchived ? c.archived : !c.archived)), [list, showArchived]);
  const set = (k: keyof typeof EMPTY, v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="grid gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <form onSubmit={create} className="space-y-3 rounded-card border border-line bg-card p-5 lg:self-start">
        <h2 className="text-base font-bold">Novo cupom</h2>
        <input aria-label="Código" value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="CÓDIGO" className={`${input} font-mono`} />
        <input aria-label="Nome" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Nome (opcional)" className={input} maxLength={60} />
        <input aria-label="Descrição" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Descrição (opcional)" className={input} maxLength={140} />
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Tipo" value={form.kind} onChange={(e) => set('kind', e.target.value)} className={input}>
            <option value="percent">Percentual</option>
            <option value="fixed">Valor fixo</option>
          </select>
          {form.kind === 'percent' ? (
            <input aria-label="Percentual" type="number" min={1} max={99} value={form.percent} onChange={(e) => set('percent', e.target.value)} placeholder="%" className={input} />
          ) : (
            <input aria-label="Valor (R$)" type="number" min={0.01} step="0.01" value={form.amount_off} onChange={(e) => set('amount_off', e.target.value)} placeholder="R$" className={input} />
          )}
          <input aria-label="Compra mínima" type="number" min={0} step="0.01" value={form.min_purchase} onChange={(e) => set('min_purchase', e.target.value)} placeholder="Compra mínima" className={input} />
          <input aria-label="Limite de usos" type="number" min={1} value={form.max_uses} onChange={(e) => set('max_uses', e.target.value)} placeholder="Limite de usos" className={input} />
          <label className="text-[11px] text-muted">Início<input type="datetime-local" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)} className={`${input} mt-1 [color-scheme:dark]`} /></label>
          <label className="text-[11px] text-muted">Fim<input type="datetime-local" value={form.expires_at} onChange={(e) => set('expires_at', e.target.value)} className={`${input} mt-1 [color-scheme:dark]`} /></label>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[11px] text-muted">Jogos (nenhum = todos)</legend>
          <div className="flex flex-wrap gap-1.5">
            {GAMES.map((g) => {
              const on = form.games.includes(g.slug);
              return (
                <button key={g.slug} type="button" aria-pressed={on} onClick={() => set('games', on ? form.games.filter((x) => x !== g.slug) : [...form.games, g.slug])} className={`rounded-full border px-2.5 py-1 text-[11px] ${on ? 'border-brand/50 bg-brand/15 text-white' : 'border-line text-zinc-400'}`}>
                  {g.label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <Toggle label="Público" hint="Aparece para todos os clientes em Cupons." checked={form.is_public} onChange={(v) => set('is_public', v)} />
        <Err text={err} />
        <button type="submit" className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">Criar cupom</button>
      </form>

      <Card title="Cupons" right={<button type="button" onClick={() => setShowArchived(!showArchived)} className="text-xs font-semibold text-zinc-400 hover:text-white">{showArchived ? 'Ver ativos' : 'Ver arquivados'}</button>}>
        {list === null ? <p className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando…</p> : shown.length === 0 ? <p className="text-sm text-muted">Nenhum cupom.</p> : (
          <ul className="divide-y divide-line">
            {shown.map((c) => {
              const st = stats.get(c.id);
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold">{c.code} <span className="font-sans text-xs text-muted">{c.kind === 'fixed' ? formatBRL(n2(c.amount_off)) : `${c.percent ?? 0}%`}</span></p>
                    <p className="text-[11px] text-muted">
                      {c.owner_user_id ? (c.source === 'reward' ? 'Recompensa' : 'Pessoal') : c.is_public ? 'Público' : 'Privado'}
                      {' · '}{c.uses ?? 0}{c.max_uses ? `/${c.max_uses}` : ''} usos
                      {c.expires_at ? ` · até ${new Date(c.expires_at).toLocaleDateString('pt-BR')}` : ''}
                      {st ? ` · ${st.redemptions} resgates, ${formatBRL(st.total_discount)} de desconto, ${formatBRL(st.sales)} em vendas` : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {!c.archived && (
                      <button type="button" onClick={() => patch(c.id, { active: !c.active })} className={`rounded-lg border px-3 py-1 text-xs font-semibold ${c.active ? 'border-mint/30 text-mint' : 'border-line text-zinc-400'}`}>{c.active ? 'Ativo' : 'Inativo'}</button>
                    )}
                    <button type="button" onClick={() => patch(c.id, { archived: !c.archived, active: c.archived ? c.active : false })} className="rounded-lg border border-line px-3 py-1 text-xs text-zinc-400 hover:text-white">{c.archived ? 'Restaurar' : 'Arquivar'}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-zinc-600">Cupons não são apagados: arquivar preserva o histórico de uso.</p>
      </Card>
    </div>
  );
}

/* ------------------------------ Recompensas ------------------------------ */

function Rewards() {
  const [tiers, setTiers] = useState<RewardTier[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const load = () => listTiers(true).then(setTiers).catch((e: Error) => { setTiers([]); setErr(e.message); });
  useEffect(() => { load(); }, []);
  const save = async (t: RewardTier) => {
    setErr(null);
    if (!(t.threshold > 0) || !(t.percent >= 1 && t.percent <= 99) || !/^#[0-9a-f]{6}$/i.test(t.color)) return setErr('Valor mínimo > 0, percentual 1–99 e cor em #RRGGBB.');
    try {
      await adminUpdateTier(t.id, { name: t.name, color: t.color, threshold: t.threshold, percent: t.percent, coupon_valid_days: t.coupon_valid_days, active: t.active });
      setSaved(t.id);
      setTimeout(() => setSaved(null), 1500);
    } catch (e) { setErr((e as Error).message); }
  };
  const upd = (id: string, p: Partial<RewardTier>) => setTiers((l) => (l ?? []).map((t) => (t.id === id ? { ...t, ...p } : t)));
  return (
    <Card title="Níveis de recompensa">
      <p className="mb-4 text-xs text-muted">Mudanças valem para novos resgates. Cupons já gerados continuam como foram criados.</p>
      <Err text={err} />
      {tiers === null ? <Spinner className="h-4 w-4" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted"><th className="py-2">Nível</th><th>Cor</th><th>A partir de (R$)</th><th>%</th><th>Validade (dias)</th><th>Ativo</th><th /></tr></thead>
            <tbody>
              {tiers.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="py-2 pr-2"><input aria-label="Nome" value={t.name} onChange={(e) => upd(t.id, { name: e.target.value })} className={input} style={{ color: t.color }} /></td>
                  <td className="pr-2"><input aria-label="Cor" value={t.color} onChange={(e) => upd(t.id, { color: e.target.value })} className={`${input} w-24 font-mono`} /></td>
                  <td className="pr-2"><input aria-label="Valor mínimo" type="number" value={t.threshold} onChange={(e) => upd(t.id, { threshold: Number(e.target.value) })} className={`${input} w-28`} /></td>
                  <td className="pr-2"><input aria-label="Percentual" type="number" value={t.percent} onChange={(e) => upd(t.id, { percent: Number(e.target.value) })} className={`${input} w-20`} /></td>
                  <td className="pr-2"><input aria-label="Validade" type="number" value={t.coupon_valid_days ?? ''} onChange={(e) => upd(t.id, { coupon_valid_days: e.target.value ? Number(e.target.value) : null })} className={`${input} w-24`} /></td>
                  <td className="pr-2"><input aria-label="Ativo" type="checkbox" checked={t.active} onChange={(e) => upd(t.id, { active: e.target.checked })} className="h-4 w-4 accent-[#8965E8]" /></td>
                  <td><button type="button" onClick={() => save(t)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-500">{saved === t.id ? 'Salvo' : 'Salvar'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------ Auditoria ------------------------------ */

function Audit() {
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { adminSelect<Record<string, unknown>>('admin_audit', 100).then(setRows).catch((e: Error) => { setRows([]); setErr(e.message); }); }, []);
  return (
    <Card title="Ações do dono (últimas 100)">
      <Err text={err} />
      {rows === null ? <Spinner className="h-4 w-4" /> : rows.length === 0 ? <p className="text-sm text-muted">Nenhum registro.</p> : (
        <ul className="divide-y divide-line text-xs">
          {rows.map((r) => (
            <li key={String(r.id)} className="flex flex-wrap justify-between gap-2 py-2">
              <span><strong className="text-zinc-200">{String(r.action)}</strong> em {String(r.table_name)} {r.row_id ? <span className="font-mono text-muted">{String(r.row_id).slice(0, 8)}</span> : null}</span>
              <span className="text-muted">{fmt(r.created_at as string)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------ Página ------------------------------ */

export default function AdminPage({ isOwner, checking }: { isOwner: boolean; checking: boolean }) {
  const [tab, setTab] = useState<Tab>('overview');
  if (checking) return <main className="flex items-center justify-center gap-2 py-32 text-sm text-muted"><Spinner className="h-4 w-4" /> Conferindo acesso…</main>;
  if (!isOwner) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-bold">Acesso restrito</h1>
        <p className="mt-2 text-sm text-muted">Esta área é só para o dono da loja.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">Painel da loja</h1>
      <div role="tablist" aria-label="Painel" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${tab === id ? 'border-brand text-white' : 'border-transparent text-zinc-500 hover:text-zinc-200'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === 'overview' && <Overview />}
        {tab === 'pricing' && <Pricing />}
        {tab === 'queue' && <Queue />}
        {tab === 'coupons' && <Coupons />}
        {tab === 'rewards' && <Rewards />}
        {tab === 'audit' && <Audit />}
      </div>
    </main>
  );
}
