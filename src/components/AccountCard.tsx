import GameCover from './GameCover';
import FavoriteButton from './FavoriteButton';
import SafeImage, { ImagePlaceholder } from './SafeImage';
import { emailOf, phoneOf, regionOf, twoFactorOf } from '../lib/valorant';
import { cardStats, getAccountStats, getPreviewImages, looksUnavailable } from '../lib/account';
import { formatBRL, getAccountMeta } from '../lib/format';
import { priceOf } from '../lib/catalog';
import { robloxAvatar } from '../lib/roblox';
import { gameInfo } from '../lib/games';
import { cardPreview, type PreviewItem } from '../lib/inventory';
import { lolTier, valorantRank } from '../lib/ranks';
import RankEmblem from './RankEmblem';
import type { Account, GameSlug } from '../types';

interface Props {
  account: Account;
  game: GameSlug;
  onOpen: (a: Account) => void;
  favorite: boolean;
  onFavorite: (a: Account) => void;
}

const chip = 'rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-100 backdrop-blur';

/** Grade de fotos (skins/armas) com "+N" na última célula quando há mais itens. */
function PhotoGrid({ urls, total, cols, max, contain }: { urls: string[]; total: number; cols: 3 | 4; max: number; contain?: boolean }) {
  const cells = urls.slice(0, max);
  const extra = Math.max(0, total - cells.length);
  return (
    <div className={`grid aspect-[16/10] gap-1 bg-bg p-1.5 ${cols === 4 ? 'grid-cols-4 grid-rows-2' : 'grid-cols-3 grid-rows-2'}`}>
      {cells.map((u, i) => {
        const last = i === cells.length - 1 && extra > 0;
        return (
          <div key={`${u}-${i}`} className="relative overflow-hidden rounded-md bg-[#12141a]">
            <SafeImage src={u} className={`h-full w-full ${contain ? 'object-contain p-1' : 'object-cover'}`} fallback={<ImagePlaceholder />} />
            {last && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm font-bold text-white">
                +{extra.toLocaleString('pt-BR')}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Grade de 8 armas/skins com o tom da raridade ao fundo (facas e raridades altas primeiro). */
function TintGrid({ items, total }: { items: PreviewItem[]; total: number }) {
  const cells = items.slice(0, 8);
  const extra = Math.max(0, total - cells.length);
  return (
    <div className="grid aspect-[16/10] grid-cols-4 grid-rows-2 gap-1 bg-bg p-1.5">
      {cells.map((it, i) => {
        const last = i === cells.length - 1 && extra > 0;
        return (
          <div
            key={`${it.url}-${i}`}
            className="relative overflow-hidden rounded-md border"
            style={{ background: `linear-gradient(180deg, ${it.color}22, #12141a 85%)`, borderColor: `${it.color}33` }}
            title={it.label ?? undefined}
          >
            <SafeImage src={it.url} className="h-full w-full object-contain p-1" fallback={<ImagePlaceholder />} />
            {last && <span className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm font-bold text-white">+{extra.toLocaleString('pt-BR')}</span>}
          </div>
        );
      })}
    </div>
  );
}

function CoverFallback({ game, image }: { game: GameSlug; image: string | null }) {
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-bg">
      <SafeImage
        src={image}
        fallback={
          <div className="h-full w-full opacity-60">
            <GameCover game={game} iconClassName="text-5xl" />
          </div>
        }
      />
    </div>
  );
}

function CardMedia({ account, game, image }: { account: Account; game: GameSlug; image: string | null }) {
  if (game === 'roblox') {
    const avatar = robloxAvatar(account) ?? image;
    return (
      <div className="flex aspect-[16/10] w-full items-center justify-center bg-[#0E1014]">
        <SafeImage
          src={avatar}
          className="h-[88%] w-auto max-w-[70%] object-contain"
          fallback={<div className="h-full w-full opacity-60"><GameCover game={game} iconClassName="text-5xl" /></div>}
        />
      </div>
    );
  }

  if (game === 'valorant' || game === 'fortnite') {
    const p = cardPreview(account, game, 8);
    if (p.items.length >= 2) return <TintGrid items={p.items} total={p.total} />;
  }
  const preview = getPreviewImages(account, 8);
  if (preview.urls.length >= 4) return <PhotoGrid urls={preview.urls} total={preview.total} cols={4} max={8} />;
  return <CoverFallback game={game} image={image} />;
}

export default function AccountCard({ account, game, onOpen, favorite, onFavorite }: Props) {
  const { title, image, tags } = getAccountMeta(account);
  const info = gameInfo(game);
  const allStats = getAccountStats(account, undefined, game);
  // O elo já aparece como emblema na foto; não repete truncado nos números.
  const stats = cardStats(allStats, game).filter((st) => !((game === 'valorant' || game === 'league-of-legends') && st.kind === 'rank'));
  const sold = looksUnavailable(account);
  const price = priceOf(account);
  const email = emailOf(account);

  const security = [
    email === 'og' ? 'E-mail OG' : email === 'included' ? 'E-mail incluso' : null,
    twoFactorOf(account) === true ? '2FA' : null,
    phoneOf(account) === true ? 'Telefone' : null,
  ].filter((x): x is string => Boolean(x));

  // Emblemas sobre a mídia: em cima conta/região/elo; embaixo skins e facas (Valorant).
  const stat = (k: string) => allStats.find((s) => s.kind === k);
  const top: { text: string; tone?: 'elo' }[] = [];
  let emblem: { icon: string | null; color: string; label: string } | null = null;
  const bottom: string[] = [];
  if (game === 'valorant') {
    const r = regionOf(account);
    const region = r.key ? r.key.toUpperCase() : stat('region')?.value;
    if (region) top.push({ text: region });
    const rank = stat('rank')?.value;
    const vr = valorantRank(rank);
    if (vr) emblem = { icon: vr.icon, color: vr.color, label: vr.label };
    else if (rank) top.push({ text: rank, tone: 'elo' });
    const skins = stat('skins');
    if (skins) bottom.push(`${skins.value} skins`);
    const knives = stat('knives');
    if (knives && (knives.raw ?? 0) > 0) bottom.push(`${knives.value} ${knives.raw === 1 ? 'faca' : 'facas'}`);
  } else if (game === 'league-of-legends') {
    const lt = lolTier(stat('rank')?.value);
    if (lt) emblem = { icon: lt.icon, color: lt.color, label: lt.label };
  } else if (game === 'fortnite') {
    const lvl = stat('level');
    if (lvl) top.push({ text: `Lvl ${lvl.value}` });
    const skins = stat('skins');
    if (skins) bottom.push(`${skins.value} skins`);
  }

  const showTags = stats.length === 0 && tags.length > 0;

  return (
    <article className={`group flex flex-col overflow-hidden rounded-card border border-line bg-card transition hover:border-zinc-600 ${sold ? 'opacity-70' : ''}`}>
      <div className="relative">
        <button type="button" onClick={() => onOpen(account)} className="block w-full text-left" aria-label={`Ver detalhes: ${title}`}>
          <CardMedia account={account} game={game} image={image} />
        </button>

        <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start gap-1">
          <span className={`${chip} inline-flex items-center gap-1`}>
            {!sold && (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-mint" aria-hidden="true">
                <path d="M5 12l5 5 9-10" />
              </svg>
            )}
            {sold ? 'Vendida' : 'Full Acesso'}
          </span>
          {top.map((t) => (
            <span key={t.text} className={t.tone === 'elo' ? 'rounded-md bg-[#2a1f4d]/90 px-2 py-0.5 text-[11px] font-semibold text-[#c9b8ff] backdrop-blur' : chip}>
              {t.text}
            </span>
          ))}
        </div>
        {bottom.length > 0 && (
          <div className="pointer-events-none absolute bottom-2 left-2 flex gap-1">
            {bottom.map((t) => (
              <span key={t} className={chip}>{t}</span>
            ))}
          </div>
        )}

        {emblem && (
          <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-1.5 rounded-lg bg-black/70 py-1 pl-1 pr-2 backdrop-blur">
            <RankEmblem icon={emblem.icon} color={emblem.color} label={emblem.label} size={22} />
            <span className="text-[11px] font-semibold" style={{ color: emblem.color }}>{emblem.label}</span>
          </div>
        )}

        <FavoriteButton active={favorite} onToggle={() => onFavorite(account)} className="absolute bottom-2 right-2 h-8 w-8" />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{info.label}</p>
          <h3 className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug text-white">{title}</h3>
        </div>

        {security.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Segurança">
            {security.map((t) => (
              <li key={t} className="rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] font-semibold text-zinc-300">{t}</li>
            ))}
          </ul>
        )}

        {stats.length > 0 && (
          <ul className={`grid gap-1.5 ${stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`} aria-label="Resumo da conta">
            {stats.map((s) => (
              <li key={s.kind} className="rounded-xl border border-line bg-bg px-2 py-2 text-center">
                <p className="truncate text-sm font-bold text-white">{s.value}</p>
                <p className="truncate text-[11px] text-zinc-500">{s.label}</p>
              </li>
            ))}
          </ul>
        )}

        {showTags && (
          <ul className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <li key={t} className="rounded-md border border-line bg-bg px-2 py-1 text-xs text-zinc-300">{t}</li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xl font-bold text-white">{formatBRL(price)}</p>
          <button
            type="button"
            onClick={() => onOpen(account)}
            disabled={sold}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-field disabled:text-zinc-500"
          >
            {sold ? 'Indisponível' : 'Ver conta'}
          </button>
        </div>
      </div>
    </article>
  );
}
