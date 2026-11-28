import { useEffect, useRef, useState, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Spinner from './Spinner';
import DeliveryScreen from './DeliveryScreen';
import GameCover from './GameCover';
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
  /** Volta para a conta (ou para os pedidos, na retomada). */
  onClose: () => void;
  /** Abre Minhas compras. */
  onGoOrders: () => void;
}

type Step = 1 | 2 | 3;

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
    /* navegação privada */
  }
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** ID do anúncio que o fornecedor reconhece (o mesmo usado para abrir os detalhes). */
export function itemIdOf(account: Account | undefined): string | null {
  if (!account) return null;
  const r = account as Record<string, unknown>;
  for (const v of [r.item_id, r.itemId, r.account_id, r.accountId, account.id]) {
    if ((typeof v === 'string' || typeof v === 'number') && String(v).trim() && /^[\w.-]{1,128}$/.test(String(v).trim())) return String(v).trim();
  }
  return null;
}

function pixErrorMessage(e: unknown): string {
  const err = e as ApiError;
  const msg = err?.message ?? '';
  if (err?.status === 401 || err?.code === 'AUTH_REQUIRED') return 'Sua sessão expirou. Entre de novo para gerar o Pix.';
  if (err?.status === 404 || /n[ãa]o encontrad|not found/i.test(msg)) return 'Esta conta não está mais disponível (pode ter sido vendida). Volte ao catálogo e escolha outra.';
  if (err?.status === 0) return msg;
  return msg || 'Não foi possível gerar o Pix agora. Tente de novo.';
}

function walletErrorMessage(e: unknown): string {
  const err = e as ApiError;
  const text = `${err?.code ?? ''} ${err?.message ?? ''}`;
  if (err?.status === 404 && !/n[ãa]o encontrad/i.test(err?.message ?? '')) return 'O pagamento com saldo ainda não está ativo na loja. Desligue "Usar saldo da carteira" para pagar com Pix.';
  if (/INSUFFICIENT_BALANCE/.test(text)) return 'Saldo insuficiente para esta compra. Adicione saldo ou pague com Pix.';
  if (/COUPON_ALREADY_USED/.test(text)) return 'Você já usou este cupom em outra compra.';
  if (/COUPON_EXPIRED/.test(text)) return 'Este cupom expirou.';
  if (/COUPON_EXHAUSTED/.test(text)) return 'Este cupom atingiu o limite de usos.';
  if (/COUPON_(NOT_FOUND|INACTIVE)/.test(text)) return 'O cupom ativo na sua conta não é mais válido.';
  if (/PRICE_UNAVAILABLE/.test(text)) return 'O preço desta conta não está disponível agora.';
  if (/AUTH_REQUIRED/.test(text)) return 'Entre na sua conta para continuar.';
  if (/n[ãa]o encontrad/i.test(err?.message ?? '')) return 'Esta conta não está mais disponível.';
  return err?.message || 'Não foi possível concluir o pagamento com saldo.';
}

/* ------------------------------ Ícones ------------------------------ */

const ic = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const IconUser = () => <svg {...ic}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" /></svg>;
const IconTicket = () => <svg {...ic}><path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8z" /><path d="M10 9l4 6" /></svg>;
const IconWallet = () => <svg {...ic}><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M16 12.5h2M3 10h18" /></svg>;
const IconShield = () => <svg {...ic} width={13} height={13}><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /></svg>;
const IconPhone = () => <svg {...ic}><path d="M5 4h3l2 5-2 1a11 11 0 0 0 6 6l1-2 5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>;
const IconBack = () => <svg {...ic} width={14} height={14}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;

/* ------------------------------ Peças ------------------------------ */

function Stepper({ step }: { step: Step }) {
  const items: [Step, string][] = [
    [1, 'Revisão'],
    [2, 'Pagamento'],
    [3, 'Entrega'],
  ];
  return (
    <ol className="flex items-center justify-center gap-2 text-sm" aria-label="Etapas da compra">
      {items.map(([n, label], i) => {
        const on = step === n;
        const done = step > n;
        return (
          <li key={n} className="flex items-center gap-2">
            <span
              aria-current={on ? 'step' : undefined}
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                on ? 'bg-brand text-white' : done ? 'bg-emerald-500/15 text-emerald-300' : 'border border-line text-zinc-500'
              }`}
            >
              {done ? '✓' : n}
            </span>
            <span className={`hidden font-semibold sm:inline ${on ? 'text-white' : 'text-zinc-500'}`}>{label}</span>
            {i < items.length - 1 && <span className="mx-1 h-px w-8 bg-line sm:w-12" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

function Panel({ icon, title, children }: { icon?: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-5">
      <h2 className="mb-4 flex items-center gap-2.5 text-base font-bold">
        {icon && <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-bg text-zinc-400">{icon}</span>}
        {title}
      </h2>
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
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-emerald-500/80' : 'border border-line bg-bg'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${checked ? 'left-[1.35rem]' : 'left-0.5 bg-zinc-400'}`} />
    </button>
  );
}

/* ------------------------------ Página ------------------------------ */

export default function CheckoutPage({ account, game, resume, onCreated, onStatus, onClose, onGoOrders }: Props) {
  const { user, profile, refreshProfile } = useAuth();
  const info = gameInfo(game);

  const meta = account ? getAccountMeta(account) : null;
  const title = meta?.title ?? resume?.title ?? 'Conta';
  const itemId = itemIdOf(account);
  const basePrice = account ? pickPrice(account.price) : resume ? checkoutPrice(resume.checkout, resume.price) : null;

  const [step, setStep] = useState<Step>(resume ? 2 : 1);
  const [wantWallet, setWantWallet] = useState(false);
  const [whatsapp, setWhatsapp] = useState(() => readLocal(WHATSAPP_KEY));

  // Cupom salvo na conta (aba Cupons). Vale na compra com saldo (regra da RPC wallet_purchase) e não se soma a outro.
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

  /* ------------------------------ Pix ------------------------------ */

  const [checkout, setCheckout] = useState<CheckoutResponse | null>(resume?.checkout ?? null);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const creating = useRef(false);

  // Valor real: o do Pix gerado (servidor) quando existe; senão, o preço da conta.
  const price = checkout ? checkoutPrice(checkout, basePrice) : basePrice;

  const balance = typeof profile?.wallet_balance === 'number' && Number.isFinite(profile.wallet_balance) ? profile.wallet_balance : 0;
  const couponDiscount = basePrice !== null && coupon.state === 'ok' ? round2((basePrice * coupon.percent) / 100) : 0;
  const walletTotal = basePrice !== null ? round2(basePrice - couponDiscount) : null;
  const walletCovers = !resume && walletTotal !== null && walletTotal > 0 && balance >= walletTotal;
  const useWallet = wantWallet && walletCovers;

  const discount = useWallet ? couponDiscount : 0;
  const walletUsed = useWallet ? walletTotal ?? 0 : 0;
  const toPay = price === null ? null : useWallet ? 0 : price;

  const createPix = () => {
    if (creating.current) return;
    if (!account || !itemId) {
      setPixError('Não encontramos o código desta conta. Volte e abra a conta de novo.');
      return;
    }
    creating.current = true;
    setPixError(null);
    createCheckout(itemId, game, title)
      .then((c) => {
        if (!c || (!c.copyPaste && !c.qrCodeImage)) throw new ApiError('O Pix não foi gerado. Tente de novo.');
        const order: CheckoutResponse = { ...c, finalPrice: checkoutPrice(c, basePrice) };
        setCheckout(order);
        onCreated(order);
      })
      .catch((e) => setPixError(pixErrorMessage(e)))
      .finally(() => {
        creating.current = false;
      });
  };

  const { result, error: pollError } = useOrderPolling(checkout);
  const paid = result?.status === 'paid';
  const credentials = result?.credentials ?? null;
  const delivered = paid && Boolean(result?.delivered);
  const failed = result?.status === 'failed';
  const mapped: OrderStatus = failed ? 'failed' : delivered && credentials !== null ? 'delivered' : paid ? 'paid' : 'pending';

  useEffect(() => {
    if (checkout && result) onStatus(checkout, mapped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapped, checkout?.externalRef]);

  // Pagou: passa para "Entrega" (mesmo antes de os dados chegarem).
  useEffect(() => {
    if (paid) setStep(3);
  }, [paid]);

  /* ------------------------------ Saldo ------------------------------ */

  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletDone, setWalletDone] = useState<WalletCheckoutResponse | null>(null);

  const payWithWallet = async () => {
    if (walletBusy) return;
    if (!itemId) {
      setWalletError('Não encontramos o código desta conta. Volte e abra a conta de novo.');
      return;
    }
    setWalletBusy(true);
    setWalletError(null);
    try {
      const res = await walletCheckout(itemId, game, title, coupon.state === 'ok' ? coupon.code : null);
      setWalletDone(res ?? { orderId: null, externalRef: null, originalPrice: basePrice, discount: couponDiscount, finalPrice: walletTotal, couponCode: null, percent: null, balance: null });
      setStep(3);
      refreshProfile().catch(() => undefined);
      if (res?.externalRef) {
        onCreated({
          orderId: res.orderId ?? null,
          externalRef: res.externalRef,
          accountId: itemId,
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

  // Forma de pagamento escolhida ao confirmar (não muda se o saldo for atualizado no meio).
  const [method, setMethod] = useState<'pix' | 'wallet'>('pix');
  const confirm = () => {
    writeLocal(WHATSAPP_KEY, whatsapp.trim());
    setStep(2);
    if (useWallet) {
      setMethod('wallet');
      payWithWallet();
    } else {
      setMethod('pix');
      if (!checkout) createPix();
    }
  };

  const qrSrc = qrImageSrc(checkout?.qrCodeImage ?? null);
  const payload = checkout?.copyPaste ?? (qrSrc ? null : checkout?.qrCodeImage ?? null);
  const backLabel = resume ? 'Voltar aos pedidos' : 'Voltar para a conta';
  const pct = coupon.state === 'ok' ? coupon.percent : 0;

  const row = (label: ReactNode, value: string, tone = 'text-zinc-200') => (
    <div className="flex items-center justify-between gap-3 text-sm">
      <dt className={tone === 'text-emerald-300' ? 'text-emerald-300' : 'text-zinc-400'}>{label}</dt>
      <dd className={`font-semibold ${tone}`}>{value}</dd>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6">
      <Stepper step={step} />

      <button
        type="button"
        onClick={onClose}
        disabled={walletBusy}
        className="mt-6 inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
      >
        <IconBack /> {backLabel}
      </button>

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          {step === 1 && (
            <>
              <Panel icon={<IconUser />} title="Seus dados">
                <div className="space-y-4">
                  <div>
                    <label htmlFor="co-email" className="mb-1.5 block text-xs font-semibold text-zinc-400">E-mail</label>
                    <input id="co-email" value={profile?.email ?? user?.email ?? ''} readOnly className="w-full cursor-default rounded-lg border border-line bg-bg px-3 py-2.5 text-sm text-zinc-200" />
                    <p className="mt-1.5 text-[11px] text-zinc-500">O pedido fica salvo na conta deste e-mail.</p>
                  </div>
                  <div>
                    <label htmlFor="co-wpp" className="mb-1.5 block text-xs font-semibold text-zinc-400">WhatsApp</label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-emerald-400"><IconPhone /></span>
                      <input
                        id="co-wpp"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="(11) 90000-0000"
                        value={whatsapp}
                        maxLength={20}
                        onChange={(e) => setWhatsapp(e.target.value.replace(/[^\d()+\s-]/g, ''))}
                        className="w-full rounded-lg border border-line bg-bg py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500">Opcional. Fica salvo só neste aparelho, para agilizar o suporte.</p>
                  </div>
                </div>
              </Panel>

              <Panel icon={<IconTicket />} title="Seu desconto exclusivo">
                <div className="space-y-3">
                  {coupon.state === 'ok' ? (
                    <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3.5">
                      <div className="text-sm">
                        <p className="font-semibold text-emerald-300">
                          Desconto de {pct}% {useWallet ? 'aplicado automaticamente' : 'no pagamento com saldo'}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-400">Cupom {coupon.code} · cupons não se somam ao seu desconto.</p>
                      </div>
                      <span className="shrink-0 font-semibold text-emerald-300">−{formatBRL(couponDiscount)}</span>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-line bg-bg p-3.5 text-sm text-zinc-400">
                      {coupon.state === 'loading' ? (
                        <span className="flex items-center gap-2"><Spinner className="h-4 w-4" /> Conferindo seu cupom…</span>
                      ) : coupon.state === 'invalid' ? (
                        <>O cupom <strong className="font-mono text-zinc-200">{coupon.code}</strong> não está mais válido.</>
                      ) : (
                        <>Nenhum cupom ativo. Valide um na aba Cupons de Minha conta. Cupons não se somam.</>
                      )}
                    </div>
                  )}

                  <div className={`flex items-center justify-between gap-4 rounded-xl border p-3.5 ${useWallet ? 'border-emerald-500/20 bg-emerald-500/[0.06]' : 'border-line bg-bg'}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-zinc-300"><IconWallet /></span>
                      <div className="min-w-0 text-sm">
                        <p className="font-semibold text-white">
                          Usar saldo da carteira
                          {walletCovers && <span className="font-semibold text-emerald-300"> · cobre 100%</span>}
                        </p>
                        <p className="text-xs text-zinc-400">
                          Disponível: <strong className="text-zinc-200">{formatBRL(balance)}</strong>
                          {!walletCovers && walletTotal !== null && !resume && <> · precisa de {formatBRL(walletTotal)}</>}
                        </p>
                      </div>
                    </div>
                    <Switch label="Usar saldo da carteira" checked={useWallet} disabled={!walletCovers} onChange={setWantWallet} />
                  </div>
                </div>
              </Panel>
            </>
          )}

          {step === 2 && method === 'wallet' && (
            <Panel icon={<IconWallet />} title="Pagamento com saldo">
              {walletBusy && (
                <p className="flex items-center gap-3 py-6 text-sm text-zinc-300">
                  <Spinner /> Confirmando o pagamento com o saldo da carteira…
                </p>
              )}
              {walletError && (
                <div className="space-y-3">
                  <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{walletError}</p>
                  <button type="button" onClick={() => { setWalletError(null); setStep(1); }} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">
                    Voltar para a revisão
                  </button>
                </div>
              )}
            </Panel>
          )}

          {step === 2 && method === 'pix' && (
            <Panel title="Pagamento via Pix">
              {!checkout && !pixError && (
                <div className="flex items-center justify-center gap-3 py-14 text-zinc-400">
                  <Spinner className="h-6 w-6" /> Gerando seu Pix…
                </div>
              )}

              {pixError && (
                <div className="space-y-4">
                  <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{pixError}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={createPix} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg">
                      Tentar novamente
                    </button>
                    <button type="button" onClick={() => { setPixError(null); setStep(1); }} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">
                      Voltar para a revisão
                    </button>
                  </div>
                </div>
              )}

              {checkout && failed && (
                <div className="space-y-4">
                  <p role="alert" className="rounded-xl border border-line bg-bg p-4 text-sm text-zinc-300">Este Pix expirou ou foi cancelado. Volte à conta e gere um novo pagamento.</p>
                  <button type="button" onClick={onClose} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">Voltar</button>
                </div>
              )}

              {checkout && !failed && (
                <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
                  <div className="mx-auto w-fit rounded-xl bg-white p-3">
                    {qrSrc ? <img src={qrSrc} alt="QR Code do Pix" className="h-48 w-48" /> : payload ? <QRCodeSVG value={payload} size={192} /> : null}
                  </div>
                  <div className="min-w-0 space-y-3">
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
                      <Spinner className="h-4 w-4" /> Aguardando pagamento. Verificamos a cada 5 segundos.
                    </p>
                    {pollError && <p className="text-xs text-zinc-500">Falha ao verificar agora, tentando de novo: {pollError}</p>}
                    <p className="text-xs text-zinc-500">
                      O Pix vale por 30 minutos{checkout.expiresAt ? ` (até ${new Date(checkout.expiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})` : ''}. Pode sair desta tela: o pedido continua em Minhas compras.
                    </p>
                  </div>
                </div>
              )}
            </Panel>
          )}

          {step === 3 && !walletDone && (
            delivered && credentials !== null ? (
              <section className="overflow-hidden rounded-2xl border border-line bg-card">
                <DeliveryScreen credentials={credentials} onDone={onGoOrders} />
              </section>
            ) : (
              <Panel title={delivered ? 'Conta entregue' : 'Pagamento aprovado'}>
                <div className="space-y-4">
                  <p className="flex items-center gap-2 text-sm text-zinc-300">
                    {!delivered && <Spinner className="h-4 w-4" />}
                    {delivered ? 'Os dados da conta estão no seu pedido, em Minhas compras.' : 'Estamos entregando a sua conta. Os dados aparecem aqui e em Minhas compras.'}
                  </p>
                  <button type="button" onClick={onGoOrders} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg">
                    Ver meus pedidos
                  </button>
                </div>
              </Panel>
            )
          )}

          {step === 3 && walletDone && (
            <Panel icon={<IconWallet />} title="Pagamento confirmado">
              <div className="space-y-4">
                <p className="text-sm text-zinc-300">
                  Pagamos <strong className="text-white">{formatBRL(walletDone.finalPrice ?? walletTotal)}</strong> com o saldo da carteira
                  {walletDone.couponCode ? ` (cupom ${walletDone.couponCode})` : ''}. Os dados da conta aparecem no seu pedido, em Minhas compras.
                </p>
                {typeof walletDone.balance === 'number' && <p className="text-xs text-zinc-500">Saldo restante: {formatBRL(walletDone.balance)}</p>}
                <button type="button" onClick={onGoOrders} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg">
                  Ver meus pedidos
                </button>
              </div>
            </Panel>
          )}
        </div>

        {/* Resumo */}
        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Resumo">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h2 className="text-base font-bold">Resumo</h2>
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-line bg-bg p-3">
              <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                <GameCover game={game} iconClassName="text-xl" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white" title={title}>{title}</p>
                <p className="text-xs text-zinc-500">Conta de {info.label}</p>
              </div>
            </div>

            <dl className="mt-4 space-y-2.5">
              {row('Subtotal', formatBRL(price))}
              {row(discount > 0 ? `Desconto (${pct}%)` : 'Desconto', discount > 0 ? `−${formatBRL(discount)}` : formatBRL(0), discount > 0 ? 'text-emerald-300' : 'text-zinc-400')}
              {row('Saldo da carteira', walletUsed > 0 ? `−${formatBRL(walletUsed)}` : formatBRL(0), walletUsed > 0 ? 'text-emerald-300' : 'text-zinc-400')}
            </dl>

            <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-4">
              <span className="text-sm font-semibold text-zinc-300">Total a pagar</span>
              <span className="text-2xl font-bold text-emerald-300">{price === null ? 'No Pix' : formatBRL(toPay)}</span>
            </div>

            {step === 1 && (
              <button
                type="button"
                onClick={confirm}
                disabled={coupon.state === 'loading'}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {useWallet ? <><IconWallet /> Pagar com saldo</> : 'Pagar com Pix'}
              </button>
            )}
            {price === null && step === 1 && <p className="mt-2 text-center text-[11px] text-zinc-500">O valor final aparece ao gerar o Pix.</p>}

            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-zinc-500">
              <IconShield /> Pagamento seguro · entrega automática
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
