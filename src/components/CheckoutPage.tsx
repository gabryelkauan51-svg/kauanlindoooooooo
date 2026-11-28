import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Spinner from './Spinner';
import DeliveryScreen from './DeliveryScreen';
import GameCover from './GameCover';
import { useAuth } from '../auth/AuthContext';
import { ApiError, createCheckout, walletCheckout } from '../lib/api';
import { checkCoupon, couponReason, type CouponCheck } from '../lib/db';
import { PIX_WINDOW_MINUTES, TERMS_VERSION } from '../lib/config';
import { maskWhatsapp, pixDeadline, whatsappOk } from '../lib/checkout';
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

function useCountdown(d: { deadline: number; offset: number } | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!d) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [d]);
  if (!d) return null;
  return Math.max(0, Math.floor((d.deadline - (now + d.offset)) / 1000));
}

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
  if (err?.code === 'TERMS_REQUIRED') return 'Aceite os Termos de Compra para continuar.';
  if (err?.code === 'ACCOUNT_UNAVAILABLE') return 'Esta conta acabou de ser vendida ou saiu do fornecedor. Volte ao catálogo e escolha outra.';
  if (err?.status === 404 || /n[ãa]o encontrad|not found/i.test(msg)) return 'Esta conta não está mais disponível (pode ter sido vendida). Volte ao catálogo e escolha outra.';
  if (err?.status === 0) return msg;
  return msg || 'Não foi possível gerar o Pix agora. Tente de novo.';
}

function walletErrorMessage(e: unknown): string {
  const err = e as ApiError;
  const text = `${err?.code ?? ''} ${err?.message ?? ''}`;
  if (err?.status === 404 && !/n[ãa]o encontrad/i.test(err?.message ?? '')) return 'O pagamento com saldo ainda não está ativo na loja. Desligue "Usar saldo da carteira" para pagar com Pix.';
  if (/INSUFFICIENT_BALANCE/.test(text)) return 'Saldo insuficiente para esta compra. Adicione saldo ou pague com Pix.';
  if (/TERMS_REQUIRED/.test(text)) return 'Aceite os Termos de Compra para continuar.';
  if (/ACCOUNT_UNAVAILABLE|ACCOUNT_ALREADY_SOLD/.test(text)) return 'Esta conta não está mais disponível. Nada foi cobrado do seu saldo.';
  if (/SUPPLIER_FAILED/.test(text)) return err?.data?.refunded ? 'O fornecedor recusou a compra agora. O valor voltou para o seu saldo.' : 'O fornecedor recusou a compra agora. Fale com o suporte no Discord para conferir seu saldo.';
  if (/BELOW_COST/.test(text)) return 'Este cupom não pode ser usado nesta conta. Remova o cupom e tente de novo.';
  if (/COUPON_MIN_PURCHASE/.test(text)) return 'O valor da compra é menor que o mínimo do cupom.';
  if (/COUPON_NOT_ELIGIBLE/.test(text)) return 'Este cupom não vale para este jogo.';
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
                on ? 'bg-brand text-white' : done ? 'bg-mint/15 text-mint' : 'border border-line text-zinc-500'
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
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-mint/80' : 'border border-line bg-bg'}`}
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
  const [whatsapp, setWhatsapp] = useState(() => maskWhatsapp(readLocal(WHATSAPP_KEY)));
  const [terms, setTerms] = useState(false);
  const [tried, setTried] = useState(false);

  // Cupom: começa com o salvo na conta (aba Cupons) e pode ser trocado aqui. As regras ficam no banco.
  const [couponInput, setCouponInput] = useState(profile?.active_coupon?.trim() ?? '');
  const [coupon, setCoupon] = useState<{ state: 'none' | 'loading' | 'ok' | 'invalid'; check: CouponCheck | null; code: string | null }>({ state: 'none', check: null, code: null });
  const applyCoupon = async (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code) return;
    setCoupon({ state: 'loading', check: null, code });
    try {
      const c = await checkCoupon(code, basePrice, game);
      setCoupon({ state: c.ok ? 'ok' : 'invalid', check: c, code });
    } catch {
      setCoupon({ state: 'invalid', check: { ok: false, reason: 'not_found' }, code });
    }
  };
  const removeCoupon = () => {
    setCoupon({ state: 'none', check: null, code: null });
    setCouponInput('');
  };
  const autoApplied = useRef(false);
  useEffect(() => {
    const saved = profile?.active_coupon?.trim();
    if (autoApplied.current || !saved || resume) return;
    autoApplied.current = true;
    setCouponInput(saved);
    applyCoupon(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.active_coupon]);

  /* ------------------------------ Pix ------------------------------ */

  const [checkout, setCheckout] = useState<CheckoutResponse | null>(resume?.checkout ?? null);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const creating = useRef(false);

  // Valor real: o do Pix gerado (servidor) quando existe; senão, o preço da conta.
  const price = checkout ? checkoutPrice(checkout, basePrice) : basePrice;

  const balance = typeof profile?.wallet_balance === 'number' && Number.isFinite(profile.wallet_balance) ? profile.wallet_balance : 0;
  // Desconto calculado pelo banco (check_coupon_for). A cobrança final é refeita no servidor.
  const couponDiscount = basePrice !== null && coupon.state === 'ok' ? round2(Math.min(basePrice, Math.max(0, coupon.check?.discount ?? 0))) : 0;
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
    createCheckout(itemId, game, title, { termsAccepted: terms, termsVersion: TERMS_VERSION })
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
      const res = await walletCheckout(itemId, game, title, coupon.state === 'ok' ? coupon.code : null, { termsAccepted: terms, termsVersion: TERMS_VERSION });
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
    setTried(true);
    if (!terms || !whatsappOk(whatsapp)) return;
    writeLocal(WHATSAPP_KEY, whatsapp.replace(/\D/g, ''));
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
  const pct = coupon.state === 'ok' && coupon.check?.kind !== 'fixed' ? coupon.check?.percent ?? 0 : 0;
  const deadline = useMemo(() => pixDeadline(checkout), [checkout]);
  const secondsLeft = useCountdown(deadline);
  const expiredView = secondsLeft === 0 && !paid;
  const [pixTab, setPixTab] = useState<'qr' | 'code'>('qr');

  const row = (label: ReactNode, value: string, tone = 'text-zinc-200') => (
    <div className="flex items-center justify-between gap-3 text-sm">
      <dt className={tone === 'text-mint' ? 'text-mint' : 'text-zinc-400'}>{label}</dt>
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
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mint"><IconPhone /></span>
                      <input
                        id="co-wpp"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="(11) 90000-0000"
                        value={whatsapp}
                        maxLength={16}
                        aria-invalid={tried && !whatsappOk(whatsapp)}
                        onChange={(e) => setWhatsapp(maskWhatsapp(e.target.value))}
                        className="w-full rounded-lg border border-line bg-field py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none"
                      />
                    </div>
                    {tried && !whatsappOk(whatsapp) ? (
                      <p role="alert" className="mt-1.5 text-[11px] text-red-300">Número incompleto. Use DDD + número, ou deixe em branco.</p>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-muted">Opcional. Fica salvo só neste aparelho, para agilizar o suporte.</p>
                    )}
                  </div>
                </div>
              </Panel>

              <Panel icon={<IconTicket />} title={coupon.state === 'ok' ? 'Seu desconto exclusivo' : 'Desconto'}>
                <div className="space-y-3">
                  {coupon.state === 'ok' ? (
                    <div className="flex items-start justify-between gap-3 rounded-xl border border-mint/25 bg-mint/[0.06] p-3.5">
                      <div className="text-sm">
                        <p className="font-semibold text-mint">
                          {coupon.check?.kind === 'fixed' ? `Cupom de ${formatBRL(coupon.check?.amount_off ?? 0)}` : `Desconto de ${pct}%`} {useWallet ? 'aplicado' : 'no pagamento com saldo'}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Cupom <span className="font-mono text-zinc-200">{coupon.code}</span> · cupons não se somam.
                          {!useWallet && ' O valor do Pix é definido pelo fornecedor, por isso o cupom vale no pagamento com saldo.'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-semibold text-mint">−{formatBRL(couponDiscount)}</span>
                        <button type="button" onClick={removeCoupon} className="text-[11px] font-medium text-zinc-400 underline-offset-2 hover:text-white hover:underline">Remover</button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="co-coupon" className="mb-1.5 block text-xs font-medium text-muted">Tem um cupom de desconto?</label>
                      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); applyCoupon(couponInput); }}>
                        <input
                          id="co-coupon"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40))}
                          placeholder="Digite o código"
                          disabled={Boolean(resume)}
                          className="min-w-0 flex-1 rounded-lg border border-line bg-field px-3 py-2.5 font-mono text-sm uppercase text-white placeholder:font-sans placeholder:normal-case placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none disabled:opacity-50"
                        />
                        <button type="submit" disabled={!couponInput.trim() || coupon.state === 'loading' || Boolean(resume)} className="rounded-lg border border-line px-4 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-40">
                          {coupon.state === 'loading' ? <Spinner className="h-4 w-4" /> : 'Aplicar'}
                        </button>
                      </form>
                      {coupon.state === 'invalid' && coupon.check && <p role="alert" className="mt-1.5 text-xs text-red-300">{couponReason(coupon.check)}</p>}
                    </div>
                  )}

                  <div className={`flex items-center justify-between gap-4 rounded-xl border p-3.5 ${useWallet ? 'border-mint/20 bg-mint/[0.06]' : 'border-line bg-bg'}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-zinc-300"><IconWallet /></span>
                      <div className="min-w-0 text-sm">
                        <p className="font-semibold text-white">
                          Usar saldo da carteira
                          {walletCovers && <span className="font-semibold text-mint"> · cobre 100%</span>}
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

              {checkout && !failed && expiredView && (
                <div className="space-y-4 rounded-xl border border-line bg-bg p-5 text-center">
                  <p className="text-base font-semibold text-white">Pix expirado</p>
                  <p className="text-sm text-muted">O prazo de {PIX_WINDOW_MINUTES} minutos terminou. Se você já pagou, aguarde: continuamos conferindo e o pedido é liberado assim que o pagamento for confirmado.</p>
                  <p role="status" className="flex items-center justify-center gap-2 text-xs text-muted"><Spinner className="h-3.5 w-3.5" /> Conferindo pagamento…</p>
                  <button type="button" onClick={onClose} className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500">Voltar</button>
                </div>
              )}

              {checkout && !failed && !expiredView && (
                <div className="space-y-4">
                  {checkout.reused && <p className="rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">Você já tinha um Pix aberto para esta conta. Mostramos o mesmo pagamento.</p>}
                  <div className="flex items-center justify-between gap-3">
                    <div role="tablist" aria-label="Forma de pagar o Pix" className="flex rounded-lg border border-line bg-field p-0.5">
                      {([['qr', 'QR Code'], ['code', 'Copia e Cola']] as const).map(([k, label]) => (
                        <button key={k} type="button" role="tab" aria-selected={pixTab === k} onClick={() => setPixTab(k)} className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${pixTab === k ? 'bg-card text-white shadow-soft' : 'text-zinc-400 hover:text-zinc-200'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {secondsLeft !== null && (
                      <p className={`font-mono text-sm font-semibold tabular-nums ${secondsLeft < 120 ? 'text-amber-300' : 'text-zinc-200'}`} aria-label="Tempo restante para pagar">
                        {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}
                      </p>
                    )}
                  </div>

                  {pixTab === 'qr' ? (
                    <div className="mx-auto w-fit rounded-xl bg-white p-3">
                      {qrSrc ? <img src={qrSrc} alt="QR Code do Pix" className="h-52 w-52" /> : payload ? <QRCodeSVG value={payload} size={208} /> : <p className="p-6 text-sm text-zinc-700">QR indisponível. Use o Copia e Cola.</p>}
                    </div>
                  ) : (
                    payload ? <p className="max-h-28 overflow-y-auto break-all rounded-lg border border-line bg-bg p-3 font-mono text-xs text-zinc-300">{payload}</p> : <p className="text-sm text-muted">Código indisponível. Use o QR Code.</p>
                  )}

                  {payload && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (await copyText(payload)) {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        }
                      }}
                      className="w-full rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark"
                    >
                      {copied ? 'Código copiado' : 'Copiar código Pix'}
                    </button>
                  )}
                  <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-zinc-300">
                    <Spinner className="h-4 w-4" /> Aguardando pagamento. A confirmação é automática.
                  </p>
                  {pollError && <p className="text-xs text-muted">Falha ao verificar agora, tentando de novo.</p>}
                  <p className="text-xs text-muted">Pode sair desta tela: o pedido continua em Minhas compras, com o mesmo Pix.</p>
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
              {discount > 0 && row(pct ? `Desconto (${pct}%)` : 'Desconto', `−${formatBRL(discount)}`, 'text-mint')}
              {walletUsed > 0 && row('Saldo da carteira', `−${formatBRL(walletUsed)}`, 'text-mint')}
            </dl>

            <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-4">
              <span className="text-sm font-semibold text-zinc-300">Total a pagar</span>
              <span className="text-2xl font-bold text-white">{price === null ? 'No Pix' : formatBRL(toPay)}</span>
            </div>

            {step === 1 && (
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-zinc-300">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => setTerms(e.target.checked)}
                  aria-invalid={tried && !terms}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-line bg-field accent-[#8965E8]"
                />
                <span>
                  Li e concordo com os{' '}
                  <a href="#/termos" target="_blank" rel="noopener" className="font-semibold text-brand-light underline-offset-2 hover:underline">Termos de Compra</a>.
                </span>
              </label>
            )}
            {step === 1 && tried && !terms && <p role="alert" className="mt-1.5 text-[11px] text-red-300">Aceite os Termos de Compra para continuar.</p>}
            {step === 1 && (
              <button
                type="button"
                onClick={confirm}
                disabled={coupon.state === 'loading' || !terms}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3.5 text-base font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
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
