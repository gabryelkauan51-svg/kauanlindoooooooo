import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import GameBanner from './GameBanner';
import SteamSection from './SteamSection';
import FiltersSidebar, { PRICE_RANGES } from './FiltersSidebar';
import AccountGrid from './AccountGrid';
import Spinner from './Spinner';
import { useCatalog } from '../hooks/useCatalog';
import { metricNumber, searchableText } from '../lib/account';
import { DEFAULT_ORDER, ORDER_OPTIONS, isOrder, priceOf, sortAccounts } from '../lib/catalog';
import { applyAdvanced, countActive, filtersFor, isAdvActive, type AdvValues } from '../lib/filters';
import { gameInfo } from '../lib/games';
import { navigate } from '../lib/router';
import { applyValorantFilters, flat, isValorantFilterActive } from '../lib/valorant';
import { EMPTY_INVENTORY, EMPTY_VALORANT, type Account, type GameSlug, type InventoryFilters, type Order, type ValorantFilters } from '../types';

interface Props {
  game: GameSlug;
  query: URLSearchParams;
  onOpen: (a: Account) => void;
  isFavorite: (a: Account) => boolean;
  onFavorite: (a: Account) => void;
}

const PER_PAGE = 24;

const toNum = (v: string): number | null => {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

/** Posição da lista ao abrir uma conta (voltar devolve o cliente ao mesmo ponto). */
export const CATALOG_SCROLL = new Map<GameSlug, number>();

/** Filtros guardados por jogo enquanto o site está aberto (voltar da conta mantém tudo). */
const FILTER_MEMORY = new Map<GameSlug, { inventory: InventoryFilters; valorant: ValorantFilters; adv: AdvValues; page: number }>();

export default function CatalogPage({ game, query, onOpen, isFavorite, onFavorite }: Props) {
  const info = gameInfo(game);

  // Estado que fica na URL (compartilhável): busca, ordenação e faixa de preço.
  const q = query.get('q') ?? '';
  const order: Order = isOrder(query.get('ordem')) ? (query.get('ordem') as Order) : DEFAULT_ORDER;
  const priceIndex = Math.min(PRICE_RANGES.length - 1, Math.max(0, Number(query.get('preco') ?? 0) || 0));

  const setQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(query);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || (k === 'ordem' && v === DEFAULT_ORDER) || (k === 'preco' && v === '0')) next.delete(k);
      else next.set(k, v);
    }
    navigate({ name: 'game', game, query: next }, { replace: true, keepScroll: true });
  };

  const memory = FILTER_MEMORY.get(game);
  const [inventory, setInventory] = useState<InventoryFilters>(memory?.inventory ?? EMPTY_INVENTORY);
  const [valorant, setValorant] = useState<ValorantFilters>(memory?.valorant ?? EMPTY_VALORANT);
  const [adv, setAdv] = useState<AdvValues>(memory?.adv ?? {});
  const [page, setPage] = useState(memory?.page ?? 1);
  const [reloadKey, setReloadKey] = useState(0);
  const [batches, setBatches] = useState(1);
  const [drawer, setDrawer] = useState(false);
  const [searchInput, setSearchInput] = useState(q);

  // Troca de jogo: restaura o que estava salvo daquele jogo.
  const lastGame = useRef(game);
  useEffect(() => {
    if (lastGame.current === game) return;
    lastGame.current = game;
    const m = FILTER_MEMORY.get(game);
    setInventory(m?.inventory ?? EMPTY_INVENTORY);
    setValorant(m?.valorant ?? EMPTY_VALORANT);
    setAdv(m?.adv ?? {});
    setPage(m?.page ?? 1);
    setBatches(1);
  }, [game]);
  useEffect(() => {
    FILTER_MEMORY.set(game, { inventory, valorant, adv, page });
  }, [game, inventory, valorant, adv, page]);
  useEffect(() => setSearchInput(q), [q]);

  // Busca com debounce (e botão "Buscar" para aplicar na hora).
  useEffect(() => {
    if (searchInput === q) return;
    const t = setTimeout(() => setQuery({ q: searchInput.trim() || null }), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const range = PRICE_RANGES[priceIndex] ?? PRICE_RANGES[0];
  const advDefs = useMemo(() => filtersFor(game), [game]);
  const apiOrder = order === 'price_asc' || order === 'price_desc' ? order : undefined;

  useEffect(() => setBatches(1), [game, priceIndex, order, reloadKey]);
  const { items, serverTotal, loading, loadingMore, error, hasMore } = useCatalog(
    { game, priceFrom: range.from || undefined, priceTo: range.to || undefined, order: apiOrder },
    reloadKey,
    batches,
  );

  const invActive =
    game === 'valorant' &&
    (inventory.withSkins || inventory.withKnife || inventory.skinQuery.trim() !== '' || inventory.minSkins !== '' || inventory.minKnives !== '' || inventory.minVp !== '');
  const anyFilter = invActive || (game === 'valorant' && isValorantFilterActive(valorant)) || (game !== 'valorant' && isAdvActive(adv)) || q.trim() !== '';

  useEffect(() => setPage(1), [anyFilter, order, priceIndex, q]);

  const { visible, unavailable } = useMemo(() => {
    const from = toNum(range.from);
    const to = toNum(range.to);
    let list = items.filter((a) => {
      if (from === null && to === null) return true;
      const p = priceOf(a);
      if (p === null) return false;
      return (from === null || p >= from) && (to === null || p <= to);
    });

    const terms = flat(q).trim().split(/\s+/).filter(Boolean);
    if (terms.length) list = list.filter((a) => {
      const hay = flat(searchableText(a));
      return terms.every((t) => hay.includes(t));
    });

    const missing: string[] = [];
    if (game === 'valorant') {
      const metrics = new Map<Account, { skins: number | null; knives: number | null; vp: number | null }>();
      for (const a of list) metrics.set(a, { skins: metricNumber(a, 'skins'), knives: metricNumber(a, 'knives'), vp: metricNumber(a, 'vpSpent') });
      const has = (k: 'skins' | 'knives' | 'vp') => list.some((a) => metrics.get(a)?.[k] !== null);
      const needSkins = inventory.withSkins ? 1 : toNum(inventory.minSkins);
      const needKnives = inventory.withKnife ? Math.max(1, toNum(inventory.minKnives) ?? 1) : toNum(inventory.minKnives);
      const needVp = toNum(inventory.minVp);
      const skinsOk = needSkins === null || has('skins');
      const knivesOk = needKnives === null || has('knives');
      const vpOk = needVp === null || has('vp');
      if (!skinsOk) missing.push('skins');
      if (!knivesOk) missing.push('facas');
      if (!vpOk) missing.push('VP gasto');
      const sq = flat(inventory.skinQuery.trim());
      list = list.filter((a) => {
        const m = metrics.get(a);
        if (!m) return true;
        if (needSkins !== null && skinsOk && (m.skins ?? 0) < needSkins) return false;
        if (needKnives !== null && knivesOk && (m.knives ?? 0) < needKnives) return false;
        if (needVp !== null && vpOk && (m.vp ?? 0) < needVp) return false;
        if (sq && !flat(searchableText(a)).includes(sq)) return false;
        return true;
      });
      const res = applyValorantFilters(list, valorant);
      list = res.list;
      missing.push(...res.unavailable);
    } else if (advDefs.length) {
      const res = applyAdvanced(list, advDefs, adv);
      list = res.list;
      missing.push(...res.unavailable);
    }
    // Ordena a lista inteira (preço convertido em número) ANTES de paginar.
    return { visible: sortAccounts(list, order), unavailable: missing };
  }, [items, range, q, inventory, valorant, adv, advDefs, game, order]);

  useEffect(() => {
    const y = CATALOG_SCROLL.get(game);
    if (y === undefined || items.length === 0) return;
    CATALOG_SCROLL.delete(game);
    requestAnimationFrame(() => window.scrollTo({ top: y }));
  }, [game, items.length]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PER_PAGE));
  const pageItems = visible.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [totalPages, page]);

  const clearFilters = () => {
    setInventory(EMPTY_INVENTORY);
    setValorant(EMPTY_VALORANT);
    setAdv({});
    setPage(1);
    setSearchInput('');
    setQuery({ q: null, preco: null });
  };

  const scrollToList = () => setTimeout(() => document.getElementById('lista')?.scrollIntoView({ behavior: 'smooth' }), 40);
  const filterCount = countActive(adv) + (invActive ? 1 : 0) + (game === 'valorant' && isValorantFilterActive(valorant) ? 1 : 0) + (priceIndex > 0 ? 1 : 0);

  // Contador honesto: só mostra "N contas disponíveis" quando o número é real.
  const countLine = () => {
    if (loading && items.length === 0) return <span className="text-muted">Buscando contas…</span>;
    const n = visible.length.toLocaleString('pt-BR');
    const complete = !hasMore && !loadingMore;
    const filtered = anyFilter || priceIndex > 0;
    let text: ReactNode;
    if (!filtered && serverTotal !== null && serverTotal >= items.length) {
      text = <><strong className="text-white">{serverTotal.toLocaleString('pt-BR')}</strong> contas disponíveis</>;
    } else if (complete) {
      text = <><strong className="text-white">{n}</strong> {visible.length === 1 ? 'conta disponível' : 'contas disponíveis'}</>;
    } else {
      text = <><strong className="text-white">{n}</strong> {visible.length === 1 ? 'conta' : 'contas'} entre as {items.length.toLocaleString('pt-BR')} carregadas</>;
    }
    return (
      <>
        {text}
        {loadingMore && <span className="ml-2 inline-flex items-center gap-1.5 text-muted"><Spinner className="h-3.5 w-3.5" /> carregando mais…</span>}
      </>
    );
  };

  const sidebar = (mobile: boolean) => (
    <FiltersSidebar
      game={game}
      priceIndex={priceIndex}
      onPrice={(i) => setQuery({ preco: String(i) })}
      inventory={inventory}
      onInventory={setInventory}
      valorant={valorant}
      onValorant={setValorant}
      advDefs={advDefs}
      adv={adv}
      onAdv={setAdv}
      onClear={clearFilters}
      unavailable={unavailable}
      items={items}
      resultCount={visible.length}
      onDone={mobile ? () => { setDrawer(false); scrollToList(); } : undefined}
    />
  );

  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-5">
      <button
        type="button"
        onClick={() => navigate({ name: 'home' })}
        className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        Categorias
      </button>

      <GameBanner game={game} title={info.label} />
      {game === 'steam' && <div className="mt-6"><SteamSection onBrowse={scrollToList} /></div>}

      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        <aside className="hidden w-72 shrink-0 lg:sticky lg:top-20 lg:block lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pr-1" aria-label="Filtros">
          {sidebar(false)}
        </aside>

        <section className="min-w-0 flex-1" aria-live="polite">
          <div id="lista" className="scroll-mt-24" />
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery({ q: searchInput.trim() || null });
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <label htmlFor="busca" className="sr-only">Buscar contas</label>
              <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                id="busca"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={`Buscar contas de ${info.label.toUpperCase()}...`}
                className="w-full rounded-xl border border-line bg-card py-2.5 pl-10 pr-24 text-sm text-white placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none"
              />
              <button type="submit" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-brand px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-dark">
                Buscar
              </button>
            </div>
            <div className="flex gap-2">
              <label htmlFor="ordem" className="sr-only">Ordenar por</label>
              <select
                id="ordem"
                value={order}
                onChange={(e) => setQuery({ ordem: e.target.value })}
                className="min-w-[10rem] flex-1 rounded-xl border border-line bg-card px-3 py-2.5 text-sm font-medium text-white focus:border-brand/60 focus:outline-none sm:flex-none"
              >
                {ORDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <button
                type="button"
                onClick={() => setDrawer(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-sm font-medium text-zinc-200 lg:hidden"
              >
                Filtros{filterCount ? <span className="rounded-full bg-brand/20 px-1.5 text-[11px] font-bold text-brand-light">{filterCount}</span> : null}
              </button>
            </div>
          </form>

          <div className="mb-4 mt-3 flex items-center justify-between gap-3 text-sm text-muted">
            <p>{countLine()}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-white disabled:opacity-50"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" /></svg>
              Atualizar
            </button>
          </div>

          <AccountGrid
            items={pageItems}
            game={game}
            loading={loading}
            error={error}
            page={page}
            totalPages={totalPages}
            hasNext={page < totalPages}
            onPage={(p) => {
              setPage(p);
              scrollToList();
            }}
            onOpen={onOpen}
            isFavorite={isFavorite}
            onFavorite={onFavorite}
            onRetry={() => setReloadKey((k) => k + 1)}
            onClear={anyFilter || priceIndex > 0 ? clearFilters : undefined}
          />

          {hasMore && !loadingMore && !error && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setBatches((b) => b + 1)}
                className="rounded-xl border border-line bg-card px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
              >
                Carregar mais contas
              </button>
              <p className="mt-2 text-xs text-muted">Busca, filtros e ordenação valem para todas as contas carregadas.</p>
            </div>
          )}
        </section>
      </div>

      {/* Painel de filtros no celular */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Filtros">
          <div className="absolute inset-0 bg-black/70" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col bg-bg shadow-soft">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-semibold">Filtros</p>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Fechar filtros" className="rounded-lg border border-line px-2.5 py-1 text-sm text-zinc-300">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">{sidebar(true)}</div>
          </div>
        </div>
      )}
    </main>
  );
}
