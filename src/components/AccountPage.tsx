import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Spinner from './Spinner';
import FavoriteButton from './FavoriteButton';
import InventoryGrid from './InventoryGrid';
import GameCover from './GameCover';
import SafeImage from './SafeImage';
import RobloxTabs from './RobloxTabs';
import { RegionFlag } from './ValorantFilterBlocks';
import { fetchAccountDetails } from '../lib/api';
import { downloadAccountImage, getAccountStats, looksUnavailable, summaryStats, type Stat, type StatKind } from '../lib/account';
import { formatBRL, getAccountMeta, pickPrice } from '../lib/format';
import { gameInfo } from '../lib/games';
import { TIERS, discountOf, emailOf, findValue, flat, lastActivityOf, phoneOf, regionOf, relativeTimePt, toBool, twoFactorOf } from '../lib/valorant';
import { robloxAvatar } from '../lib/roblox';
import type { Account, GameSlug, Skin } from '../types';

interface Props {
  account: Account;
  game: GameSlug;
  onBack: () => void;
  onBuy: (a: Account) => void;
  favorite: boolean;
  onFavorite: (a: Account) => void;
  /** Esta conta já foi comprada pelo cliente: troca "Comprar" por "Ver minha compra". */
  purchased?: { onOpen: () => void } | null;
}


/* ------------------------------ Ícones ------------------------------ */

const sv = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const ico = 'h-4 w-4 shrink-0 text-zinc-500';

const IconGlobe = () => <svg {...sv} className={ico}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>;
const IconMail = () => <svg {...sv} className={ico}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M4 7l8 6 8-6" /></svg>;
const IconPhone = () => <svg {...sv} className={ico}><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>;
const IconKey = () => <svg {...sv} className={ico}><rect x="4" y="10" width="16" height="10" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2" /></svg>;
const IconClock = () => <svg {...sv} className={ico}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
const IconBack = () => <svg {...sv} width={16} height={16} strokeWidth={2.2}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;

/** Ícone discreto de cada métrica. */
const STAT_ICON: Partial<Record<StatKind, ReactNode>> = {
  skins: <svg {...sv} className={ico}><path d="M3 14l8-8 4 1 6-3-2 6 1 4-8 8z" /></svg>,
  knives: <svg {...sv} className={ico}><path d="M4 20l9-9M13 11l7-7-1 6-6 5" /></svg>,
  agents: <svg {...sv} className={ico}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" /></svg>,
  champions: <svg {...sv} className={ico}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" /></svg>,
  level: <svg {...sv} className={ico}><path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8z" /></svg>,
  currency: <svg {...sv} className={ico}><circle cx="12" cy="12" r="8.5" /><path d="M9 9l3 6 3-6" /></svg>,
  radianite: <svg {...sv} className={ico}><path d="M12 3l6 9-6 9-6-9z" /></svg>,
  pickaxes: <svg {...sv} className={ico}><path d="M4 20l9-9M8 5c4-1 8 0 11 3-3 0-6 1-8 3" /></svg>,
  emotes: <svg {...sv} className={ico}><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14c1 1.5 2.2 2 3.5 2s2.5-.5 3.5-2M9 10h.01M15 10h.01" /></svg>,
};

/* ------------------------------ Peças ------------------------------ */

function InfoRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-bg px-4 py-3">
      <dt className="flex items-center gap-2.5 text-sm text-zinc-400">
        {icon}
        {label}
      </dt>
      <dd className="text-right text-sm font-semibold text-zinc-100">{children}</dd>
    </div>
  );
}

const Ok = ({ children }: { children: ReactNode }) => <span className="text-mint">✓ {children}</span>;
const Warn = ({ children }: { children: ReactNode }) => <span className="text-amber-300">⚠ {children}</span>;
const Muted = ({ children }: { children: ReactNode }) => <span className="font-medium text-zinc-500">{children}</span>;

/** Emblema do elo (ícone próprio da loja, sem arte oficial), na cor do elo. */
function EloEmblem({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5l8 4.5v10l-8 4.5-8-4.5V7z" fill={`${color}22`} stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8.2 11.2L12 7.6l3.8 3.6M8.2 15.4L12 11.8l3.8 3.6" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function tierOfText(rank: string) {
  const t = flat(rank);
  return TIERS.find((x) => x.re.test(t)) ?? null;
}

/** Ordem das métricas na grade (Valorant segue a referência). */
const GRID_ORDER: Partial<Record<GameSlug, StatKind[]>> = {
  valorant: ['skins', 'knives', 'agents', 'level', 'currency', 'radianite'],
  fortnite: ['skins', 'pickaxes', 'emotes', 'level', 'currency'],
};
const GRID_LABEL: Partial<Record<GameSlug, Partial<Record<StatKind, string>>>> = {
  valorant: { currency: 'Valorant Points', level: 'Nível' },
};

/* ------------------------------ Página ------------------------------ */

export default function AccountPage({ account, game, onBack, onBuy, favorite, onFavorite, purchased }: Props) {
  const [detail, setDetail] = useState<Account>(account);
  const [skins, setSkins] = useState<Skin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [availability, setAvailability] = useState<string | null>(null);

  const info = gameInfo(game);
  const raw = account as Record<string, unknown>;
  // ID que abriu os detalhes; é o mesmo enviado ao Pix (os detalhes podem trazer outro "id" interno).
  const accountId = String(raw.item_id ?? raw.itemId ?? account.id);

  const load = (signal?: AbortSignal) =>
    fetchAccountDetails(accountId, game, signal).then((res) => {
      const d = (res?.account ?? {}) as Record<string, unknown>;
      setDetail({ ...account, ...(res?.account ?? {}), item_id: accountId, price: pickPrice(d.price, account.price) } as Account);
      setSkins(Array.isArray(res?.skins) ? res.skins : []);
      setError(null);
    });

  useEffect(() => {
    window.scrollTo({ top: 0 });
    const ctrl = new AbortController();
    setLoading(true);
    load(ctrl.signal)
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, accountId, game]);

  const meta = getAccountMeta(detail);
  const allStats = useMemo(() => getAccountStats(detail, game === 'roblox' ? undefined : skins, game), [detail, skins, game]);
  const summary = useMemo(() => summaryStats(allStats, game), [allStats, game]);
  const price = pickPrice(detail.price, account.price);
  const sold = looksUnavailable(detail);
  const discount = discountOf(detail);

  const rank = allStats.find((s) => s.kind === 'rank')?.value ?? null;
  const tier = rank ? tierOfText(rank) : null;

  // Grade de métricas (sem o elo, que tem card próprio).
  const grid: Stat[] = useMemo(() => {
    const base = summary.filter((s) => s.kind !== 'rank');
    const order = GRID_ORDER[game];
    const labels = GRID_LABEL[game] ?? {};
    const sorted = order ? [...order.map((k) => base.find((s) => s.kind === k)).filter((s): s is Stat => Boolean(s)), ...base.filter((s) => !order.includes(s.kind))] : base;
    return sorted.map((s) => (labels[s.kind] ? { ...s, label: labels[s.kind]! } : s));
  }, [summary, game]);

  const region = regionOf(detail);
  const regionLabel = region.label ?? allStats.find((s) => s.kind === 'region')?.value ?? null;
  const email = emailOf(detail);
  const twoFa = twoFactorOf(detail);
  const phone = phoneOf(detail);
  const activity = lastActivityOf(detail);

  // O preço final é confirmado pelo servidor ao gerar o Pix; a falta dele aqui não bloqueia a compra.
  const canBuy = !sold && !loading;

  // Roblox: passes/produtos com jogo já aparecem em "Onde a conta investiu"; o inventário mostra o resto.
  const inventorySkins =
    game === 'roblox'
      ? skins.filter((s) => !(s && typeof s === 'object' && ['game', 'gameName', 'game_name', 'universe', 'experience', 'place'].some((k) => typeof (s as Record<string, unknown>)[k] === 'string')))
      : skins;

  const verify = async () => {
    setChecking(true);
    setAvailability(null);
    try {
      await load();
      setAvailability('verificada');
    } catch {
      setAvailability('erro');
    } finally {
      setChecking(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    await downloadAccountImage(meta.image, {
      id: accountId,
      title: meta.title,
      game: info.label,
      accent: info.accent,
      price: formatBRL(price),
      stats: summary.map((s) => ({ label: s.label, value: s.value })),
    });
    setDownloading(false);
  };

  const avatar = game === 'roblox' ? robloxAvatar(detail) ?? meta.image : null;

  // Fortnite: só linhas que o fornecedor realmente mandou.
  const fortniteRows: [string, string, 'ok' | 'warn' | null][] = [];
  if (game === 'fortnite') {
    const yn = (re: RegExp, label: string, yes: string, no: string, yesTone: 'ok' | 'warn' = 'ok') => {
      const b = toBool(findValue(detail, re));
      if (b !== null) fortniteRows.push([label, b ? yes : no, b ? yesTone : null]);
    };
    const txt = (re: RegExp, label: string) => {
      const v = findValue(detail, re);
      if ((typeof v === 'string' && v.trim()) || typeof v === 'number') fortniteRows.push([label, String(v), null]);
    };
    txt(/^(platform|plataforma|platforms)$/, 'Plataforma');
    txt(/^(level|lvl|accountlevel|battlepasslevel)$/, 'Level');
    txt(/(vbucks|v_bucks)/, 'V-Bucks');
    yn(/(canchangeemail|emailchange|changeemail|trocaemail)/, 'Troca de e-mail', 'Disponível', 'Indisponível');
    const when = findValue(detail, /(emailchangedate|changeemailat|emailchangeavailable)/);
    if (typeof when === 'string' && when.trim()) fortniteRows.push(['Troca disponível em', Number.isFinite(Date.parse(when)) ? new Date(when).toLocaleDateString('pt-BR') : when, null]);
    yn(/xbox/, 'Xbox vinculado', 'Sim', 'Não', 'warn');
    yn(/(psn|playstation)/, 'PSN vinculada', 'Sim', 'Não', 'warn');
    yn(/(nintendo|switch)/, 'Nintendo vinculada', 'Sim', 'Não', 'warn');
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6">
      {/* Voltar + título */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
      >
        <IconBack /> {info.label}
      </button>

      <header className="mt-5 flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-line">
            <GameCover game={game} iconClassName="text-2xl" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md border border-mint/25 bg-mint/10 px-2 py-0.5 text-[11px] font-semibold text-mint">
                {sold ? 'Vendida' : 'Full Acesso'}
              </span>
              {regionLabel && region.key && (
                <span className="inline-flex items-center gap-1 rounded-md border border-line bg-card px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                  <RegionFlag region={region.key} /> {region.key.toUpperCase()}
                </span>
              )}
            </div>
            <h1 className="mt-1 text-xl font-bold leading-snug sm:text-2xl">{meta.title}</h1>
          </div>
        </div>
        <FavoriteButton active={favorite} onToggle={() => onFavorite(detail)} className="h-10 shrink-0 px-3" label={favorite ? 'Favoritada' : 'Favoritar'} />
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          {sold && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm font-semibold text-red-200">
              Esta conta já foi vendida e não está mais disponível para compra.
            </p>
          )}

          {avatar && game !== 'roblox' && (
            <div className="flex h-64 items-center justify-center overflow-hidden rounded-2xl border border-line bg-[#0E1014]">
              <SafeImage src={avatar} className="h-[90%] w-auto max-w-full object-contain" loading="eager" />
            </div>
          )}

          {/* Elo atual + métricas */}
          {(rank || grid.length > 0) && (
            <section aria-label="Resumo da conta" className="grid gap-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
              {rank && (
                <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4 sm:flex-col sm:items-start sm:justify-center">
                  <EloEmblem color={tier?.color ?? '#9AA3AF'} />
                  <div>
                    <p className="text-xs text-zinc-500">Elo atual</p>
                    <p className="text-lg font-bold" style={{ color: tier?.color ?? undefined }}>{rank}</p>
                  </div>
                </div>
              )}
              {grid.length > 0 && (
                <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${rank ? '' : 'sm:col-span-2 lg:grid-cols-4'}`}>
                  {grid.map((s) => (
                    <li key={s.kind} className="rounded-xl border border-line bg-card px-4 py-3">
                      <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                        {STAT_ICON[s.kind] ?? null}
                        {s.label}
                      </p>
                      <p className="mt-1 truncate text-lg font-bold text-zinc-100">{s.value}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {meta.description && <p className="max-w-prose text-sm leading-relaxed text-zinc-300">{meta.description}</p>}

          {/* Informações da conta */}
          <section aria-labelledby="info-title" className="rounded-2xl border border-line bg-card p-5">
            <h2 id="info-title" className="text-base font-bold">Informações da conta</h2>
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              <InfoRow icon={region.key ? <RegionFlag region={region.key} /> : <IconGlobe />} label="Região">
                {regionLabel ?? <Muted>Não informada</Muted>}
              </InfoRow>
              <InfoRow icon={<IconMail />} label="E-mail">
                {email === 'og' ? <Ok>Incluso (OG)</Ok> : email === 'included' ? <Ok>Incluso</Ok> : email === 'none' ? <Muted>Sem e-mail</Muted> : <Muted>Não informado</Muted>}
              </InfoRow>
              <InfoRow icon={<IconPhone />} label="Telefone">
                {phone === true ? <Warn>Vinculado</Warn> : phone === false ? <Ok>Sem telefone</Ok> : <Muted>Não informado</Muted>}
              </InfoRow>
              <InfoRow icon={<IconKey />} label="Autenticação 2FA">
                {twoFa === true ? <Warn>Ativada</Warn> : twoFa === false ? <Ok>Desativada</Ok> : <Muted>Não informada</Muted>}
              </InfoRow>
            </dl>
            {twoFa === true && (
              <p className="mt-3 text-xs text-zinc-500">Com 2FA ativada, o código de acesso chega no e-mail entregue no pedido (botão "Acessar e-mail" em Minhas compras).</p>
            )}
          </section>

          {game === 'roblox' && <RobloxTabs account={detail} skins={skins} loading={loading} />}

          {game === 'fortnite' && fortniteRows.length > 0 && (
            <section aria-labelledby="fn-title" className="rounded-card border border-brand/15 bg-brand/[0.03] p-5">
              <h2 id="fn-title" className="text-base font-bold">Detalhes da conta Fortnite</h2>
              <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                {fortniteRows.map(([label, value, tone]) => (
                  <div key={label} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2.5 text-sm">
                    <dt className="text-muted">{label}</dt>
                    <dd className={`font-semibold ${tone === 'ok' ? 'text-mint' : tone === 'warn' ? 'text-amber-300' : 'text-zinc-100'}`}>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* Atividade */}
          <section aria-labelledby="atv-title" className="rounded-2xl border border-line bg-card p-5">
            <h2 id="atv-title" className="text-base font-bold">Atividade</h2>
            <dl className="mt-3">
              <InfoRow icon={<IconClock />} label="Última atividade">
                {activity ? (
                  <span>
                    {relativeTimePt(activity)}
                    <span className="block text-xs font-normal text-zinc-500">{activity.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </span>
                ) : (
                  <Muted>Não informada</Muted>
                )}
              </InfoRow>
            </dl>
          </section>

          {/* Inventário */}
          {game !== 'roblox' && <section aria-labelledby="inv-title" className="rounded-2xl border border-line bg-card p-4 sm:p-5">
            <h2 id="inv-title" className="mb-4 text-base font-bold">
              Inventário da conta {!loading && inventorySkins.length > 0 && <span className="text-zinc-500">{inventorySkins.length.toLocaleString('pt-BR')}</span>}
            </h2>
            {loading ? (
              <div className="flex items-center gap-3 py-8 text-sm text-zinc-400">
                <Spinner /> Carregando inventário…
              </div>
            ) : (
              <>
                {error && <p role="alert" className="mb-4 text-sm text-red-300">Não foi possível carregar todos os detalhes. {error}</p>}
                <InventoryGrid skins={inventorySkins} game={game} />
              </>
            )}
          </section>}
        </div>

        {/* Compra */}
        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Compra">
          <div className="space-y-4 rounded-2xl border border-line bg-card p-5">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs text-zinc-500">Preço final</p>
                {discount && <span className="rounded-md border border-mint/25 bg-mint/10 px-1.5 py-0.5 text-[11px] font-semibold text-mint">−{discount}%</span>}
              </div>
              <p className="text-3xl font-bold text-white">{price !== null ? formatBRL(price) : loading ? '…' : 'Calculado no Pix'}</p>
              <p className="mt-1 text-xs text-zinc-500">Pix ou saldo da carteira, sem taxas extras.</p>
            </div>

            {purchased ? (
              <button type="button" onClick={purchased.onOpen} className="w-full rounded-xl bg-brand px-6 py-3.5 text-base font-semibold text-white transition hover:bg-brand-dark">
                Já comprado · Ver minha compra
              </button>
            ) : (
              <button
                type="button"
                disabled={!canBuy}
                onClick={() => onBuy({ ...detail, item_id: accountId, price })}
                className="w-full rounded-xl bg-brand px-6 py-3.5 text-base font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-field disabled:text-zinc-500"
              >
                {sold ? 'Conta vendida' : loading ? 'Carregando…' : 'Comprar'}
              </button>
            )}
            <p className="-mt-1 text-center text-[11px] text-muted">
              Antes de pagar você confirma os <a href="#/termos" target="_blank" rel="noopener" className="font-semibold text-brand-light hover:underline">Termos de Compra</a>. Grave a tela até o primeiro login.
            </p>

            <div className="space-y-2">
              <button type="button" onClick={verify} disabled={checking} className="w-full rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-60">
                {checking ? 'Verificando…' : 'Verificar se está disponível'}
              </button>
              <p role="status" aria-live="polite" className="min-h-[1rem] text-center text-xs text-zinc-500">
                {availability === 'verificada' && (sold ? 'Esta conta não está mais disponível.' : 'Conta disponível agora.')}
                {availability === 'erro' && 'Não foi possível verificar agora. Tente de novo.'}
              </p>
              <button type="button" onClick={download} disabled={downloading} className="w-full rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-60">
                {downloading ? 'Gerando imagem…' : 'Baixar imagem da conta'}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
