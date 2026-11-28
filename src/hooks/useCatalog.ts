import { useEffect, useState } from 'react';
import { fetchCatalog } from '../lib/api';
import { accountKey } from '../lib/account';
import type { Account, CatalogParams, CatalogResponse } from '../types';

interface State {
  /** Todas as contas carregadas até agora (sem repetição). */
  items: Account[];
  /** Total informado pelo servidor, quando é confiável (maior que o que já veio). */
  serverTotal: number | null;
  /** true enquanto a primeira página não chegou. */
  loading: boolean;
  /** true enquanto as páginas seguintes ainda estão chegando. */
  loadingMore: boolean;
  error: string | null;
  /** O servidor ainda tem mais páginas além do limite atual. */
  hasMore: boolean;
}

/** Máximo por página aceito pela função `catalog`. */
export const PAGE_SIZE = 48;
/** Páginas buscadas por "lote" (48 × 10 = 480 contas). */
export const PAGES_PER_BATCH = 10;

/**
 * Decide se vale pedir a próxima página. Não confia só em `total`: a função `catalog` usa
 * `total = items.length` quando o fornecedor não informa, o que travava a lista em uma página.
 */
function mayHaveMore(res: CatalogResponse, page: number, got: number): boolean {
  const p = res?.pagination ?? {};
  if (p.hasMore === false) return false;
  if (typeof p.totalPages === 'number' && p.totalPages > 0 && page >= p.totalPages) return false;
  if (p.hasMore === true) return true;
  return got >= PAGE_SIZE;
}

/**
 * Catálogo do jogo. Busca as páginas do servidor em sequência (a primeira aparece na hora)
 * para que filtros, ordenação e paginação valham para a lista inteira, e não só para uma página.
 * `batches` aumenta o limite de páginas ("Carregar mais contas").
 */
export function useCatalog(params: Omit<CatalogParams, 'page' | 'perPage'>, reloadKey = 0, batches = 1, enabled = true): State {
  const [state, setState] = useState<State>({ items: [], serverTotal: null, loading: true, loadingMore: false, error: null, hasMore: false });
  const key = JSON.stringify(params);

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    setState({ items: [], serverTotal: null, loading: true, loadingMore: false, error: null, hasMore: false });

    (async () => {
      const seen = new Set<string>();
      const all: Account[] = [];
      let serverTotal: number | null = null;
      const maxPages = PAGES_PER_BATCH * Math.max(1, batches);

      for (let page = 1; page <= maxPages; page++) {
        let res: CatalogResponse;
        try {
          res = await fetchCatalog({ ...params, page, perPage: PAGE_SIZE }, ctrl.signal);
        } catch (e) {
          if (ctrl.signal.aborted) return;
          // Falha numa página seguinte: mantém o que já veio.
          if (page > 1) {
            setState((s) => ({ ...s, loadingMore: false, hasMore: false }));
            return;
          }
          setState({ items: [], serverTotal: null, loading: false, loadingMore: false, error: (e as Error)?.message || 'Erro ao carregar o catálogo.', hasMore: false });
          return;
        }
        if (ctrl.signal.aborted) return;

        const list = Array.isArray(res?.items) ? res.items : [];
        let added = 0;
        for (const a of list) {
          const k = accountKey(a);
          if (seen.has(k)) continue;
          seen.add(k);
          all.push(a);
          added++;
        }
        const t = res?.pagination?.total;
        if (typeof t === 'number' && t > all.length) serverTotal = t;

        // Página sem nada novo = fornecedor ignorou o "page": para aqui.
        const more = added > 0 && mayHaveMore(res, page, list.length);
        const reachedCap = page >= maxPages;
        setState({
          items: [...all],
          serverTotal,
          loading: false,
          loadingMore: more && !reachedCap,
          error: null,
          hasMore: more && reachedCap,
        });
        if (!more) return;
      }
    })();

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reloadKey, batches, enabled]);

  return state;
}
