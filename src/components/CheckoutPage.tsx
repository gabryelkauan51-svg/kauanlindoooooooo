import { useEffect, useRef, useState, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Spinner from './Spinner';
import DeliveryScreen from './DeliveryScreen';
import { useAuth } from '../auth/AuthContext';
import { ApiError, createCheckout, walletCheckout } from '../lib/api';
import { validateCoupon } from '../lib/db';
import { checkoutPrice, copyText, formatBRL, getAccountMeta, pickPrice, qrImageSrc } from '../lib/format';
import { gameInfo } from '../lib/games';
import { useOrderPolling } from '../hooks/useOrderPolling';
import type { Account, CheckoutResponse, GameSlug, OrderStatus, WalletCheckoutResponse } from '../types';

interface Props {
  /** Nova compra. */
  account?: Account;
  game: GameSlug;
  /** Retoma um Pix já criado (vai direto para a etapa de pagamento). */
  resume?: { checkout: CheckoutResponse; title: string | null; price: number | null };
  onCreated: (c: CheckoutResponse) => void;
  onStatus: (c: CheckoutResponse, status: OrderStatus) => void;
  /** Fecha o checkout e volta para a conta (ou para os pedidos, no caso de retomada). */
  onClose: () => void;
  /** Abre Minhas compras (depois de concluir). */
  onGoOrders: () => void;
}

type Step = 1 | 2 | 3;
type Method = 'pix' | 'wallet';

const WHATSAPP_KEY = 'kauan-store:whatsapp';

const readLocal = (k: string) => {
  try {
    return window.localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
const writeLocal = (k: string, v: string) => {
  try {
    if (v) window.localStorage.setItem(k, v);
    else window.localStorage.removeItem(k);
  } catch {
    /* navegação privada: segue sem salvar */
  }
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Mensagens claras para os códigos devolvidos pela compra com saldo. */
function walletErrorMessage(e: unknown): string {
  const err = e as ApiError;
  const text = `${err?.code ?? ''} ${err?.message ?? ''}`;
  if (err?.status === 404) return 'O pagamento com saldo ainda não está ativo na loja. Desligue "Usar saldo da carteira" para pagar com Pix.';
  if (/INSUFFICIENT_BALANCE/.test(text)) return 'Saldo insuficiente para esta compra. Adicione saldo ou pague com Pix.';
  if (/COUPON_ALREADY_USED/.test(text)) return 'Você já usou este cupom em outra compra.';
  if (/COUPON_EXPIRED/.test(text)) return 'Este cupom expirou.';
  if (/COUPON_EXHAUSTED/.test(text)) return 'Este cupom atingiu o limite de usos.';
  if (/COUPON_(NOT_FOUND|INACTIVE)/.test(text)) return 'O cupom ativo na sua conta não é mais válido.';
  if (/PRICE_UNAVAILABLE/.test(text)) return 'O preço desta conta não está disponível agora.';
  if (/AUTH_REQUIRED/.test(text)) return 'Entre na sua conta para continuar.';
  return err?.message || 'Não foi possível concluir o pagamento com saldo.';
}

/* ------------------------------ Peças visuais ------------------------------ */

function Stepper({ step }: { step: Step }) {
  const items: [Step, string][] = [
    [1, 'Revisão'],
    [2, 'Pagamento'],
    [3, 'Entrega'],
  ];
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Etapas da compra">
      {items.map(([n, label], i) => {
        const done = step > n;
        const on = step === n;
        return (
          <li key={n} className="flex items-center gap-2">
            <span
              aria-current={on ? 'step' : undefined}
              className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold ${
                on ? 'border-brand bg-brand text-white' : done ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300' : 'border-line text-zinc-500'
              }`}
            >
              {done ? '✓' : n}
            </span>
            <span className={`hidden font-semibold sm:inline ${on ? 'text-white' : 'text-zinc-500'}`}>{label}</span>
            {i < items.length - 1 && <span className="mx-1 h-px w-6 bg-line sm:w-10" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

function Panel({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'border-brand bg-brand' : 'border-line bg-bg'}`}
    >
      <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full transition ${checked ? 'translate-x-5 bg-white' : 'bg-zinc-400'}`} />
    </button>
  );
}

/* ------------------------------ Página ------------------------------ */

export default function CheckoutPage({ account, game, resume, onCreated, onStatus, onClose, onGoOrders }: Props) {
  const { user, profile, refreshProfile } = useAuth();
  const info = gameInfo(game);

  const meta = account ? getAccountMeta(account) : null;
  const title = meta?.title ?? resume?.title ?? 'Conta';
  const image = meta?.image ?? null;
  const price = account ? pickPrice(account.price) : resume ? checkoutPrice(resume.checkout, resume.price) : null;

  const [step, setStep] = useState<Step>(resume ? 2 : 1);
  const [method, setMethod] = useState<Method>('pix');
  const [whatsapp, setWhatsapp] = useState(() => readLocal(WHATSAPP_KEY));

  // Cupom salvo na conta (aba Cupons). Só é aplicado na compra com saldo (regra da RPC wallet_purchase).
  const couponCode = profile?.active_coupon?.trim() || null;
  const [coupon, setCoupon] = useState<{ state: 'none' | 'loading' | 'ok' | 'invalid'; percent: number; code: string | null }>({ state: 'none', percent: 0, code: null });
  useEffect(() => {
    if (!couponCode) {
      setCoupon({ state: 'none', percent: 0, code: null });
      return;
    }
    let alive = true;
    setCoupon({ state: 'loading', percent: 0, code: couponCode });
    validateCoupon(couponCode)
      .then((c) => alive && setCoupon(c ? { state: 'ok', percent: c.percent, code: c.code } : { state: 'invalid', percent: 0, code: couponCode }))
      .catch(() => alive && setCoupon({ state: 'invalid', percent: 0, code: couponCode }));
    return () => {
      alive = false;
    };
  }, [couponCode]);

  const balance = typeof profile?.wallet_balance === 'number' && Number.isFinite(profile.wallet_balance) ? profile.wallet_balance : 0;
  const couponDiscount = price !== null && coupon.state === 'ok' ? round2((price * coupon.percent) / 100) : 0;
  const walletTotal = price !== null ? round2(price - couponDiscount) : null;
  const walletCovers = walletTotal !== null && walletTotal > 0 && balance >= walletTotal;
  const useWallet = method === 'wallet' && walletCovers;

  // Resumo: com saldo o cupom vale e o saldo cobre tudo; no Pix o valor é o do pedido.
  const discount = useWallet ? couponDiscount : 0;
  const walletUsed = useWallet ? walletTotal ?? 0 : 0;

  /* ------------------------------ Pix ------------------------------ */

  const [checkout, setCheckout] = useState<CheckoutResponse | null>(resume?.checkout ?? null);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const creating = useRef(false);

  const createPix = () => {
    if (!account || creating.current) return;
    const acc = account as Record<string, unknown>;
    const accountId = acc.item_id ?? acc.itemId ?? acc.id;
    if (accountId === undefined || accountId === null || accountId === '') {
      setPixError('ID do item não encontrado.');
      return;
    }
    creating.current = true;
    setPixError(null);
    createCheckout(String(accountId), game, title)
      .then((c) => {
        const order: CheckoutResponse = { ...c, finalPrice: checkoutPrice(c, account.price) };
        setCheckout(order);
        onCreated(order);
      })
      .catch((e: Error) => setPixError(e.message))
      .finally(() => {
        creating.current = false;
      });
  };

  const { result, error: pollError } = useOrderPolling(checkout);
  const paid = result?.status === 'paid';
  const credentials = result?.credentials ?? null;
  const delivered = paid && Boolean(result?.delivered) && credentials !== null;
  const failed = result?.status === 'failed';
  const mapped: OrderStatus = failed ? 'failed' : delivered ? 'delivered' : paid ? 'paid' : 'pending';

  useEffect(() => {
    if (checkout && result) onStatus(checkout, mapped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapped, checkout?.externalRef]);

  useEffect(() => {
    if (delivered) setStep(3);
  }, [delivered]);

  /* ------------------------------ Saldo ------------------------------ */

  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletDone, setWalletDone] = useState<WalletCheckoutResponse | null>(null);

  const payWithWallet = async () => {
    if (!account || walletBusy) return;
    const acc = account as Record<string, unknown>;
    const accountId = acc.item_id ?? acc.itemId ?? acc.id;
    setWalletBusy(true);
    setWalletError(null);
    try {
      const res = await walletCheckout(String(accountId), game, title, coupon.state === 'ok' ? coupon.code : null);
      setWalletDone(res ?? null);
      setStep(3);
      refreshProfile().catch(() => undefined);
      if (res?.externalRef) {
        onCreated({
          orderId: res.orderId ?? null,
          externalRef: res.externalRef,
          accountId: String(accountId),
          game,
          displayPrice: res.finalPrice ?? null,
          chargedAmount: res.finalPrice ?? null,
          finalPrice: res.finalPrice ?? null,
          qrCodeImage: null,
          copyPaste: null,
          expiresAt: null,
        });
      }
    } catch (e) {
      setWalletError(walletErrorMessage(e));
    } finally {
      setWalletBusy(false);
    }
  };

  /* ------------------------------ Ações ------------------------------ */

  const confirm = () => {
    writeLocal(WHATSAPP_KEY, whatsapp.trim());
    if (useWallet) {
      setStep(2);
      payWithWallet();
    } else {
      setStep(2);
      if (!checkout) createPix();
    }
  };

  // No Pix, o valor que vale é o do pedido criado (o servidor pode atualizar o preço).
  const subtotal = !useWallet && checkout ? checkoutPrice(checkout, price) : price;
  const toPay = subtotal === null ? null : useWallet ? 0 : subtotal;

  const qrSrc = qrImageSrc(checkout?.qrCodeImage ?? null);
  const payload = checkout?.copyPaste ?? (qrSrc ? null : checkout?.qrCodeImage ?? null);
  const pixAmount = checkout ? checkoutPrice(checkout, price) : price;
  const backLabel = resume ? '← Voltar aos pedidos' : '← Voltar para a conta';
  const primaryLabel = useWallet ? 'Pagar com saldo' : 'Pagar com Pix';

  const summaryRow = (label: string, value: string, tone = 'text-zinc-200') => (
    <div className="flex items-center justify-between gap-3 text-sm">
      <dt className="text-zinc-400">{label}</dt>
      <dd className={`font-semibold ${tone}`}>{value}</dd>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onClose}
          disabled={walletBusy}
          className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          {backLabel}
        </button>
        <Stepper step={step} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Coluna esquerda */}
        <div className="min-w-0 space-y-5">
          {step === 1 && (
            <>
              <Panel title="Seus dados">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="co-email" className="mb-1.5 block text-xs font-semibold text-zinc-400">E-mail</label>
                    <input
                      id="co-email"
                      value={profile?.email ?? user?.email ?? ''}
                      readOnly
                      className="w-full cursor-default rounded-lg border border-line bg-bg px-3 py-2.5 text-sm text-zinc-300"
                    />
                    <p className="mt-1.5 text-[11px] text-zinc-500">E-mail da sua conta. Os dados da compra ficam em Minhas compras.</p>
                  </div>
                  <div>
                    <label htmlFor="co-wpp" className="mb-1.5 block text-xs font-semibold text-zinc-400">WhatsApp</label>
                    <input
                      id="co-wpp"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="(11) 90000-0000"
                      value={whatsapp}
                      maxLength={20}
                      onChange={(e) => setWhatsapp(e.target.value.replace(/[^\d()+\s-]/g, ''))}
                      className="w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                    />
                    <p className="mt-1.5 text-[11px] text-zinc-500">Opcional. Fica salvo só neste aparelho, para você informar ao suporte se precisar.</p>
                  </div>
                </div>
              </Panel>

              <Panel title="Seu desconto exclusivo">
                <div className="space-y-4">
                  {coupon.state === 'none' && (
                    <p className="rounded-xl border border-line bg-bg p-3 text-sm text-zinc-400">
                      Nenhum cupom ativo. Você pode validar um cupom na aba Cupons de Minha conta.
                    </p>
                  )}
                  {coupon.state === 'loading' && (
                    <p className="flex items-center gap-2 rounded-xl border border-line bg-bg p-3 text-sm text-zinc-400">
                      <Spinner className="h-4 w-4" /> Conferindo o cupom {coupon.code}…
                    </p>
                  )}
                  {coupon.state === 'invalid' && (
                    <p className="rounded-xl border border-line bg-bg p-3 text-sm text-zinc-400">
                      O cupom <strong className="font-mono text-zinc-200">{coupon.code}</strong> não está mais válido e não será aplicado.
                    </p>
                  )}
                  {coupon.state === 'ok' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-sm">
                      <span>
                        Cupom <strong className="font-mono">{coupon.code}</strong> · {coupon.percent}% de desconto
                      </span>
                      <span className="font-semibold text-emerald-300">−{formatBRL(couponDiscount)}</span>
                    </div>
                  )}
                  <p className="text-xs leading-relaxed text-zinc-500">
                    Cupons não se somam: vale um cupom por compra. O desconto do cupom é aplicado no pagamento com o saldo da carteira.
                  </p>

                  <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-bg p-3">
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-white">Usar saldo da carteira</p>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Saldo disponível: <strong className="text-zinc-200">{formatBRL(balance)}</strong>
                        {walletCovers && walletTotal !== null && (
                          <>
                            {' '}· abatimento de <strong className="text-zinc-200">{formatBRL(walletTotal)}</strong>
                          </>
                        )}
                      </p>
                      {!walletCovers && price !== null && (
                        <p className="mt-1 text-xs text-zinc-500">
                          A compra com saldo precisa cobrir o valor total ({formatBRL(walletTotal)}). Adicione saldo na Carteira ou pague com Pix.
                        </p>
                      )}
                    </div>
                    <Switch label="Usar saldo da carteira" checked={useWallet} disabled={!walletCovers} onChange={(on) => setMethod(on ? 'wallet' : 'pix')} />
                  </div>
                </div>
              </Panel>
            </>
          )}

          {step === 2 && useWallet && !resume && (
            <Panel title="Pagamento com saldo">
              {walletBusy && (
                <p className="flex items-center gap-3 py-8 text-sm text-zinc-300">
                  <Spinner /> Confirmando o pagamento com o saldo da carteira…
                </p>
              )}
              {walletError && (
                <div className="space-y-3">
                  <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{walletError}</p>
                  <button type="button" onClick={() => setStep(1)} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">
                    Voltar para a revisão
                  </button>
                </div>
              )}
            </Panel>
          )}

          {step === 2 && !useWallet && (
            <Panel title="Pagamento via Pix" aside={checkout?.expiresAt ? <span className="text-xs text-zinc-500">Válido até {new Date(checkout.expiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span> : undefined}>
              {!checkout && !pixError && (
                <div className="flex items-center justify-center gap-3 py-16 text-zinc-400">
                  <Spinner className="h-6 w-6" /> Gerando seu Pix…
                </div>
              )}

              {pixError && (
                <div className="space-y-4">
                  <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">Não foi possível gerar o Pix. {pixError}</p>
                  <button type="button" onClick={createPix} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg">
                    Tentar novamente
                  </button>
                </div>
              )}

              {checkout && failed && (
                <div className="space-y-4">
                  <p role="alert" className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-300">
                    Este Pix expirou ou foi cancelado. Volte à conta e gere um novo pagamento.
                  </p>
                  <button type="button" onClick={onClose} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">
                    Voltar
                  </button>
                </div>
              )}

              {checkout && !failed && (
                <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
                  <div className="mx-auto w-fit rounded-xl bg-white p-3">
                    {qrSrc ? <img src={qrSrc} alt="QR Code do Pix" className="h-48 w-48" /> : payload ? <QRCodeSVG value={payload} size={192} /> : null}
                  </div>
                  <div className="min-w-0 space-y-3">
                    <div className="flex items-center justify-between rounded-xl border border-line bg-bg p-3">
                      <span className="text-sm text-zinc-400">Valor do Pix</span>
                      <span className="text-lg font-bold">{formatBRL(pixAmount)}</span>
                    </div>
                    {payload && (
                      <>
                        <p className="max-h-20 overflow-y-auto break-all rounded-lg border border-line bg-bg p-3 font-mono text-xs text-zinc-400">{payload}</p>
                        <button
                          type="button"
                          onClick={async () => {
                            if (await copyText(payload)) {
                              setCopied(true);
                              setTimeout(() => setCopied(false), 2000);
                            }
                          }}
                          className="w-full rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg"
                        >
                          {copied ? 'Código copiado' : 'Copiar código Pix'}
                        </button>
                      </>
                    )}
                    <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-zinc-300">
                      <Spinner className="h-4 w-4" />
                      {paid ? 'Pagamento aprovado. Entregando sua conta…' : 'Aguardando pagamento. Verificamos automaticamente a cada 5 segundos.'}
                    </p>
                    {pollError && <p className="text-xs text-zinc-500">Falha ao verificar agora, tentando de novo: {pollError}</p>}
                    <p className="text-xs text-zinc-500">Pode sair desta tela depois de pagar: o pedido continua em Minhas compras.</p>
                  </div>
                </div>
              )}
            </Panel>
          )}

          {step === 3 && delivered && (
            <section className="overflow-hidden rounded-2xl border border-line bg-card">
              <DeliveryScreen credentials={credentials} onDone={onGoOrders} />
            </section>
          )}

          {step === 3 && walletDone && (
            <Panel title="Pagamento confirmado">
              <div className="space-y-4">
                <p className="text-sm text-zinc-300">
                  Pagamos <strong className="text-white">{formatBRL(walletDone.finalPrice ?? walletTotal)}</strong> com o saldo da carteira
                  {walletDone.couponCode ? ` (cupom ${walletDone.couponCode})` : ''}. A entrega dos dados aparece no seu pedido, em Minhas compras.
                </p>
                {typeof walletDone.balance === 'number' && <p className="text-xs text-zinc-500">Saldo restante: {formatBRL(walletDone.balance)}</p>}
                <button type="button" onClick={onGoOrders} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg">
                  Ver meus pedidos
                </button>
              </div>
            </Panel>
          )}
        </div>

        {/* Coluna direita: resumo */}
        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Resumo">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h2 className="text-base font-bold">Resumo</h2>
            <div className="mt-4 flex items-center gap-3">
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-bg">
                {image ? (
                  <img src={image} alt="" className="h-full w-full object-cover" onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-lg" aria-hidden="true">{info.emoji}</span>
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{info.label}</p>
                <p className="line-clamp-2 text-sm font-semibold text-white" title={title}>{title}</p>
              </div>
            </div>

            <dl className="mt-5 space-y-2.5 border-t border-line pt-4">
              {summaryRow('Subtotal', formatBRL(subtotal))}
              {summaryRow('Desconto', discount > 0 ? `−${formatBRL(discount)}` : formatBRL(0), discount > 0 ? 'text-emerald-300' : 'text-zinc-400')}
              {summaryRow('Saldo da carteira', walletUsed > 0 ? `−${formatBRL(walletUsed)}` : formatBRL(0), walletUsed > 0 ? 'text-zinc-200' : 'text-zinc-400')}
            </dl>

            <div className="mt-4 flex items-end justify-between gap-3 rounded-xl border border-line bg-bg p-4">
              <span className="text-sm font-semibold text-zinc-300">Total a pagar</span>
              <span className="text-2xl font-bold text-white">{formatBRL(toPay)}</span>
            </div>

            {step === 1 && (
              <button
                type="button"
                onClick={confirm}
                disabled={price === null || coupon.state === 'loading'}
                className="mt-4 w-full rounded-xl bg-pix px-6 py-3.5 text-base font-semibold text-white transition hover:bg-pix-dark disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                {price === null ? 'Preço indisponível' : primaryLabel}
              </button>
            )}

            <p className="mt-3 text-center text-xs text-zinc-500">Pagamento seguro · entrega automática</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
