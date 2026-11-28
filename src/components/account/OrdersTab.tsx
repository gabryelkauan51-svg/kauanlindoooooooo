import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Modal from '../Modal';
import MailboxModal from './MailboxModal';
import { checkoutPrice, copyText, formatBRL, qrImageSrc } from '../../lib/format';
import { gameInfo } from '../../lib/games';
import { normalizeDelivery, deliveryAsText } from '../../lib/delivery';
import { displayStatus, formatCountdown, pixDeadline, type DisplayStatus } from '../../lib/orders';
import { DISCORD_URL, PIX_WINDOW_MINUTES } from '../../lib/config';
import type { DbOrder } from '../../types';

interface Props {
  orders: DbOrder[];
  loading: boolean;
  /** Abre o checkout do pedido (acompanhar entrega de um Pix já pago). */
  onOpenPix: (o: DbOrder) => void;
  /** Abre a conta do pedido expirado para comprar de novo. */
  onBuyAgain: (o: DbOrder) => void;
  /** Abre a página do pedido. */
  onOpenOrder: (o: DbOrder) => void;
}

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
};

/** Relógio que só roda enquanto houver Pix aguardando pagamento. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/* ------------------------------ Peças ------------------------------ */

const BADGE: Record<DisplayStatus, { cls: string; text: string }> = {
  pending: { cls: 'border-amber-400/30 bg-amber-400/10 text-amber-300', text: 'Aguardando Pagamento' },
  expired: { cls: 'border-zinc-600 bg-zinc-700/30 text-zinc-400', text: 'Pix expirado' },
  delivered: { cls: 'border-mint/30 bg-mint/10 text-mint', text: '✓ Entregue' },
  paid: { cls: 'border-zinc-600 bg-zinc-800/60 text-zinc-200', text: 'Pago · entregando' },
};

function ClockOff() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.6 5.6A9 9 0 0 0 18.4 18.4M8.5 3.7A9 9 0 0 1 20.3 15.5" />
      <path d="M12 7v3M3 3l18 18" />
    </svg>
  );
}

function Field({ label, value, hidden }: { label: string; value: string; hidden: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg p-3">
      <div className="min-w-0">
        <p className="text-xs text-zinc-500">{label}</p>
        <p className="mt-0.5 break-all font-mono text-sm text-white">{hidden ? '••••••••••' : value}</p>
      </div>
      <button
        type="button"
        onClick={async () => {
          if (await copyText(value)) {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        }}
        className={`shrink-0 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold transition hover:border-zinc-500 ${done ? 'text-mint' : 'text-zinc-200'}`}
      >
        {done ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

/** Dados entregues (login, senha, e-mail e extras). */
export function DeliveredData({ order }: { order: DbOrder }) {
  const d = normalizeDelivery(order.delivery);
  // Dados ficam ocultos por padrão; o cliente escolhe mostrar.
  const [hidden, setHidden] = useState(true);
  const [mail, setMail] = useState(false);
  const extra = d.extra.map(([k, v]) => `${k}: ${v}`).join('\n');

  return (
    <div className="space-y-4 border-t border-line pt-4">
      <button type="button" onClick={() => setHidden(!hidden)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500">
        {hidden ? 'Mostrar dados' : 'Ocultar dados'}
      </button>

      <div className="grid gap-2 sm:grid-cols-2">
        {d.login && <Field label="Login da conta" value={d.login} hidden={hidden} />}
        {d.password && <Field label="Senha da conta" value={d.password} hidden={hidden} />}
      </div>

      {d.email && (
        <section className="space-y-2 rounded-xl border border-line p-3" aria-label="Acesso ao e-mail">
          <p className="text-sm font-bold">Acesso ao e-mail</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="E-mail" value={d.email} hidden={hidden} />
            {d.emailPassword && <Field label="Senha do e-mail" value={d.emailPassword} hidden={hidden} />}
          </div>
          {d.emailPassword && (
            <button type="button" onClick={() => setMail(true)} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg">
              Acessar e-mail
            </button>
          )}
        </section>
      )}

      {extra && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-zinc-400">Informações adicionais</p>
          <pre className="whitespace-pre-wrap break-words rounded-xl border border-line bg-bg p-3 font-sans text-xs leading-relaxed text-zinc-300">{hidden ? '••••••••••' : extra}</pre>
        </div>
      )}

      {!d.login && !d.password && !d.email && !extra && (
        <p className="text-sm text-zinc-500">Os dados de acesso ainda não foram salvos neste pedido. Fale com o suporte se precisar.</p>
      )}

      {mail && d.email && <MailboxModal order={order} email={d.email} onClose={() => setMail(false)} />}
    </div>
  );
}

/** Painel completo do pedido (todos os campos entregues). */
function OrderPanel({ order, onClose }: { order: DbOrder; onClose: () => void }) {
  const d = normalizeDelivery(order.delivery);
  const [hidden, setHidden] = useState(true);
  const info = gameInfo(order.game);
  return (
    <Modal onClose={onClose} wide label="Detalhes do pedido">
      <div className="space-y-4 p-6">
        <div className="pr-10">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{info.label} · {fmtDate(order.created_at)}</p>
          <h2 className="text-xl font-bold">{order.title ?? 'Pedido'}</h2>
        </div>
        {d.all.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhum dado de acesso salvo neste pedido.</p>
        ) : (
          <dl className="divide-y divide-line rounded-xl border border-line">
            {d.all.map(([k, v], i) => (
              <div key={`${k}-${i}`} className="flex items-start justify-between gap-4 px-4 py-3">
                <dt className="text-sm text-zinc-400">{k}</dt>
                <dd className="break-all text-right font-mono text-sm text-white">{hidden ? '••••••••••' : v}</dd>
              </div>
            ))}
          </dl>
        )}
        <button type="button" onClick={() => setHidden(!hidden)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500">
          {hidden ? 'Mostrar dados' : 'Ocultar dados'}
        </button>
      </div>
    </Modal>
  );
}

/* ------------------------------ Card de pedido ------------------------------ */

function OrderCard({ order, status, now, onOpenPix, onBuyAgain, onOpenOrder }: { order: DbOrder; status: DisplayStatus; now: number; onOpenPix: () => void; onBuyAgain: () => void; onOpenOrder: () => void }) {
  const info = gameInfo(order.game);
  const [showData, setShowData] = useState(false);
  const [panel, setPanel] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const amount = checkoutPrice(order.checkout, order.final_price);
  const hasOriginal = typeof order.original_price === 'number' && typeof amount === 'number' && order.original_price > amount;
  const deadline = pixDeadline(order);
  const remaining = deadline !== null ? deadline - now : null;

  const qrSrc = qrImageSrc(order.checkout?.qrCodeImage ?? null);
  const pixCode = order.checkout?.copyPaste ?? (qrSrc ? null : order.checkout?.qrCodeImage ?? null);

  const flash = (key: string) => {
    setCopied(key);
    setTimeout(() => setCopied(null), 1600);
  };

  return (
    <li className="rounded-2xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-bg text-xl" aria-hidden="true">{info.emoji}</span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{info.label}</p>
            <h3 className="truncate text-sm font-bold" title={order.title ?? ''}>{order.title ?? 'Conta'}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${BADGE[status].cls}`}>{BADGE[status].text}</span>
              <span className="text-xs text-zinc-500">{fmtDate(order.created_at)}</span>
            </div>
          </div>
        </div>
        <div className="text-right">
          <p className="text-base font-bold">{formatBRL(amount)}</p>
          {hasOriginal && <p className="text-xs text-zinc-500 line-through">{formatBRL(order.original_price)}</p>}
        </div>
      </div>

      {/* Estado 1 — Aguardando pagamento */}
      {status === 'pending' && (
        <div className="mt-4 space-y-3 rounded-xl border border-emerald-900/60 bg-[#0C1A15] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-mint">Pague com Pix para receber a conta</p>
            {remaining !== null && (
              <span className="rounded-md border border-emerald-800/60 bg-black/20 px-2 py-0.5 font-mono text-sm font-semibold text-mint" aria-label="Tempo restante para pagar">
                {formatCountdown(remaining)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onOpenPix} className="rounded-lg bg-pix px-4 py-2 text-sm font-semibold text-white transition hover:bg-pix-dark">
              Pagar agora
            </button>
            <button
              type="button"
              disabled={!pixCode}
              onClick={async () => {
                if (pixCode && (await copyText(pixCode))) flash('pix');
              }}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copied === 'pix' ? 'Código copiado' : 'Copiar código Pix'}
            </button>
            <button
              type="button"
              disabled={!pixCode && !qrSrc}
              onClick={() => setShowQr(!showQr)}
              aria-expanded={showQr}
              className="rounded-lg border border-emerald-800/70 px-4 py-2 text-sm font-semibold text-mint transition hover:border-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showQr ? 'Esconder QR' : 'Mostrar QR'}
            </button>
          </div>
          {showQr && (
            <div className="w-fit rounded-xl bg-white p-3">
              {qrSrc ? <img src={qrSrc} alt="QR Code do Pix" className="h-44 w-44" /> : pixCode ? <QRCodeSVG value={pixCode} size={176} /> : null}
            </div>
          )}
          <p className="text-xs text-mint/60">A confirmação é automática. Assim que o Pix for aprovado, o pedido muda para Entregue.</p>
        </div>
      )}

      {/* Estado 2 — Pix expirado */}
      {status === 'expired' && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-line bg-bg p-4">
          <span className="mt-0.5 text-zinc-500"><ClockOff /></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-200">Pix expirado</p>
            <p className="mt-0.5 text-sm text-zinc-400">O prazo de {PIX_WINDOW_MINUTES} minutos para pagar terminou e o Pix não foi pago.</p>
            {order.status === 'pending' && <p className="mt-1 text-xs text-muted">Se você pagou depois do prazo, aguarde: continuamos conferindo e liberamos o pedido quando o pagamento for confirmado.</p>}
            {order.account_id && (
              <button type="button" onClick={onBuyAgain} className="mt-2 text-sm font-semibold text-brand-light underline-offset-2 transition hover:text-white hover:underline">
                Comprar de novo
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pago, aguardando a entrega */}
      {status === 'paid' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-bg p-4">
          <p className="text-sm text-zinc-300">
            {order.payment_method === 'wallet' ? 'Pago com saldo. Estamos finalizando a entrega com o fornecedor.' : 'Pagamento confirmado. Estamos entregando a sua conta.'}
            {' '}Dúvidas? <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-light hover:underline">Suporte no Discord</a>.
          </p>
          {order.checkout?.copyPaste && order.payment_method !== 'wallet' && (
            <button type="button" onClick={onOpenPix} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">
              Acompanhar entrega
            </button>
          )}
        </div>
      )}

      {/* Estado 3 — Entregue */}
      {status === 'delivered' && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowData(!showData)}
                aria-expanded={showData}
                className="rounded-lg bg-pix px-4 py-2 text-sm font-semibold text-white transition hover:bg-pix-dark"
              >
                {showData ? 'Ocultar dados da conta' : 'Ver dados da conta'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const text = deliveryAsText(normalizeDelivery(order.delivery));
                  if (text && (await copyText(text))) flash('all');
                }}
                className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500"
              >
                {copied === 'all' ? 'Copiado' : 'Copiar tudo'}
              </button>
            </div>
            <button type="button" onClick={onOpenOrder} className="text-sm font-semibold text-brand-light transition hover:text-white">
              Abrir pedido -&gt;
            </button>
          </div>
          {showData && <DeliveredData order={order} />}
          {panel && <OrderPanel order={order} onClose={() => setPanel(false)} />}
        </div>
      )}
    </li>
  );
}

/* ------------------------------ Lista ------------------------------ */

export default function OrdersTab({ orders, loading, onOpenPix, onBuyAgain, onOpenOrder }: Props) {
  const hasPending = orders.some((o) => o.status === 'pending');
  const now = useNow(hasPending);

  if (loading && orders.length === 0) return <p className="py-10 text-center text-sm text-zinc-500">Carregando seus pedidos…</p>;
  if (orders.length === 0) {
    return <div className="rounded-2xl border border-line bg-card p-10 text-center text-sm text-zinc-400">Você ainda não fez nenhuma compra.</div>;
  }

  return (
    <ul className="space-y-3">
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} status={displayStatus(o, now)} now={now} onOpenPix={() => onOpenPix(o)} onBuyAgain={() => onBuyAgain(o)} onOpenOrder={() => onOpenOrder(o)} />
      ))}
    </ul>
  );
}
