import { useEffect, useState } from 'react';
import Spinner from './Spinner';
import GameCover from './GameCover';
import SafeImage from './SafeImage';
import { DeliveredData } from './account/OrdersTab';
import { DISCORD_URL } from '../lib/config';
import { listOrderEvents } from '../lib/db';
import { checkoutPrice, formatBRL } from '../lib/format';
import { gameInfo } from '../lib/games';
import { displayStatus } from '../lib/orders';
import { getAccountStats, getPreviewImages, summaryStats } from '../lib/account';
import { getAccountMeta } from '../lib/format';
import type { Account, DbOrder, GameSlug, OrderEvent, Skin } from '../types';

interface Props {
  order: DbOrder | null;
  loading: boolean;
  onBack: () => void;
  onPay: (o: DbOrder) => void;
  onBuyAgain: (o: DbOrder) => void;
}

const fmt = (iso: string | null | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;
};

/** Resumo do anúncio guardado na compra ({ account, skins }), sem credenciais (filtradas no servidor). */
function Snapshot({ snap, game }: { snap: Record<string, unknown>; game: GameSlug }) {
  const acc = snap.account && typeof snap.account === 'object' ? (snap.account as Account) : null;
  const skins = Array.isArray(snap.skins) ? (snap.skins as Skin[]) : [];
  if (!acc) return <p className="text-sm text-muted">Este pedido foi feito antes do resumo automático e não guardou os detalhes do anúncio.</p>;
  const stats = summaryStats(getAccountStats(acc, skins, game), game).slice(0, 8);
  const images = getPreviewImages(acc, 8).urls;
  const meta = getAccountMeta(acc);
  return (
    <div className="space-y-4">
      {images.length > 0 && (
        <div className="grid grid-cols-4 gap-2">
          {images.map((src) => (
            <div key={src} className="aspect-square overflow-hidden rounded-lg border border-line bg-bg">
              <SafeImage src={src} className="h-full w-full object-contain p-1" />
            </div>
          ))}
        </div>
      )}
      {stats.length > 0 && (
        <dl className="grid grid-cols-2 gap-2">
          {stats.map((st) => (
            <div key={st.key} className="rounded-lg border border-line bg-bg px-3 py-2">
              <dt className="text-[11px] text-muted">{st.label}</dt>
              <dd className="truncate text-sm font-semibold text-white">{st.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {meta.description && <p className="whitespace-pre-line rounded-lg border border-line bg-bg p-3 text-xs leading-relaxed text-zinc-300">{String(meta.description).slice(0, 1200)}</p>}
      {skins.length > 0 && <p className="text-xs text-muted">{skins.length.toLocaleString('pt-BR')} itens no inventário registrado.</p>}
    </div>
  );
}

const EVENT_LABEL: Record<string, string> = {
  created: 'Pedido criado',
  paid: 'Pagamento confirmado',
  delivered: 'Conta entregue',
  refunded: 'Valor devolvido à carteira',
  supplier_error: 'Entrega em análise pela equipe',
  note: 'Atualização',
};

export default function OrderPage({ order, loading, onBack, onPay, onBuyAgain }: Props) {
  const [events, setEvents] = useState<OrderEvent[]>([]);
  useEffect(() => {
    if (order?.id) listOrderEvents(order.id).then(setEvents);
  }, [order?.id, order?.status]);

  if (!order) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-24 text-center">
        {loading ? (
          <p className="flex items-center justify-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando pedido…</p>
        ) : (
          <>
            <h1 className="text-xl font-bold">Pedido não encontrado</h1>
            <p className="mt-2 text-sm text-muted">Confira se você está na conta certa.</p>
            <button type="button" onClick={onBack} className="mt-6 rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200">Voltar às compras</button>
          </>
        )}
      </main>
    );
  }

  const info = gameInfo(order.game);
  const status = displayStatus(order);
  const amount = checkoutPrice(order.checkout, order.final_price);
  const snap = (order.listing_snapshot ?? {}) as Record<string, unknown>;

  // Linha do tempo: eventos gravados + datas do pedido (sem duplicar).
  const kinds = new Set(events.map((e) => e.kind));
  const timeline: { kind: string; at: string | null; text: string }[] = [
    ...(kinds.has('created') ? [] : [{ kind: 'created', at: order.created_at, text: EVENT_LABEL.created }]),
    ...events.map((e) => ({ kind: e.kind, at: e.created_at, text: EVENT_LABEL[e.kind] ?? EVENT_LABEL.note })),
    ...(!kinds.has('paid') && order.paid_at ? [{ kind: 'paid', at: order.paid_at, text: EVENT_LABEL.paid }] : []),
    ...(!kinds.has('delivered') && order.delivered_at ? [{ kind: 'delivered', at: order.delivered_at, text: EVENT_LABEL.delivered }] : []),
  ].sort((a, b) => Date.parse(a.at ?? '') - Date.parse(b.at ?? ''));

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        Minhas compras
      </button>

      <header className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-card p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl"><GameCover game={order.game} iconClassName="text-xl" /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{info.label} · Pedido {order.id.slice(0, 8).toUpperCase()}</p>
            <h1 className="truncate text-lg font-bold">{order.title ?? 'Conta'}</h1>
            <p className="text-xs text-muted">{fmt(order.created_at)}{order.payment_method === 'wallet' ? ' · pago com saldo' : ' · Pix'}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xl font-bold">{formatBRL(amount)}</p>
          {typeof order.original_price === 'number' && typeof amount === 'number' && order.original_price > amount && <p className="text-xs text-muted line-through">{formatBRL(order.original_price)}</p>}
        </div>
      </header>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          {status === 'delivered' && (
            <section className="rounded-card border border-mint/25 bg-card p-5">
              <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-mint">✓ Conta entregue</h2>
              <p className="mb-4 text-sm text-muted">Os dados ficam ocultos até você pedir para mostrar. Troque a senha assim que possível, quando a plataforma permitir.</p>
              <DeliveredData order={order} />
            </section>
          )}
          {status === 'pending' && (
            <section className="rounded-card border border-amber-400/25 bg-card p-5">
              <h2 className="text-base font-bold text-amber-200">Aguardando pagamento</h2>
              <p className="mt-1 text-sm text-muted">Pague o Pix para receber a conta automaticamente.</p>
              <button type="button" onClick={() => onPay(order)} className="mt-4 rounded-xl bg-pix px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pix-dark">Pagar agora</button>
            </section>
          )}
          {status === 'paid' && (
            <section className="rounded-card border border-line bg-card p-5">
              <h2 className="text-base font-bold">Pagamento confirmado</h2>
              <p className="mt-1 text-sm text-muted">Estamos finalizando a entrega. Os dados aparecem aqui automaticamente.</p>
            </section>
          )}
          {status === 'expired' && (
            <section className="rounded-card border border-line bg-card p-5">
              <h2 className="text-base font-bold">Pix expirado</h2>
              <p className="mt-1 text-sm text-muted">O Pix não foi pago no prazo. Se você pagou depois, aguarde: continuamos conferindo.</p>
              {order.account_id && <button type="button" onClick={() => onBuyAgain(order)} className="mt-3 text-sm font-semibold text-brand-light hover:underline">Comprar de novo</button>}
            </section>
          )}

          <section className="rounded-card border border-line bg-card p-5">
            <h2 className="mb-4 text-base font-bold">Detalhes da conta</h2>
            <Snapshot snap={snap} game={order.game} />
            <p className="mt-3 text-[11px] text-muted">Resumo salvo no momento da compra. Ele não muda se o anúncio sair do catálogo.</p>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-card border border-line bg-card p-5">
            <h2 className="mb-4 text-base font-bold">Andamento</h2>
            <ol className="relative space-y-4 border-l border-line pl-5">
              {timeline.map((t, i) => (
                <li key={`${t.kind}-${i}`} className="relative">
                  <span className={`absolute -left-[1.6rem] top-1 h-2.5 w-2.5 rounded-full ${t.kind === 'delivered' ? 'bg-mint' : t.kind === 'supplier_error' ? 'bg-amber-300' : 'bg-brand'}`} aria-hidden="true" />
                  <p className="text-sm font-semibold text-zinc-200">{t.text}</p>
                  <p className="text-xs text-muted">{fmt(t.at) ?? '—'}</p>
                </li>
              ))}
            </ol>
          </section>
          <section className="rounded-card border border-line bg-card p-5 text-sm">
            <h2 className="text-base font-bold">Precisa de ajuda?</h2>
            <p className="mt-1 text-muted">Informe o código <span className="font-mono text-zinc-200">{order.id.slice(0, 8).toUpperCase()}</span> no atendimento. Nunca envie a senha da conta.</p>
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark">Suporte no Discord</a>
          </section>
        </aside>
      </div>
    </main>
  );
}
