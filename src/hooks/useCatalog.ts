import { useEffect, useState } from 'react';
import { fetchCatalog } from '../lib/api';
import { mergeUnique } from '../lib/catalog';
import type { Account, CatalogParams, CatalogResponse, Pagination } from '../types';

interface State {
  items: Account[];
  pagination: Pagination;
  loading: boolean;
  error: string | null;
  /** Modo lista completa: true quando todas as páginas do servidor foram carregadas. */
  complete: boolean;
}

/** Páginas buscadas no modo lista completa (48 por página → até 240 contas). */
export const POOL_PAGES = 5;
export const POOL_PER_PAGE = 48;

const hasMoreAfter = (res: CatalogResponse, page: number, perPage: number) => {
  const p = res.pagination ?? {};
  const got = Array.isArray(res.items) ? res.items.length : 0;
  if (typeof p.hasMore === 'boolean') return p.hasMore;
  if (typeof p.totalPages === 'number') return page < p.totalPages;
  if (typeof p.total === 'number') return page * perPage < p.total;
  return got >= perPage;
};

/**
 * Catálogo do jogo.
 * - `pool = false`: uma página do servidor (paginação do servidor).
 * - `pool = true`: junta várias páginas para ordenar e filtrar a lista inteira ANTES de paginar
 *   (usado em "Menor/Maior preço", "Mais vendidos", "Novidades" e quando há filtros ativos).
 */
export function useCatalog(params: CatalogParams, reloadKey = 0, pool = false): State {
  const [state, setState] = useState<State>({ items: [], pagination: {}, loading: true, error: null, complete: false });
  const key = JSON.stringify(pool ? { ...params, page: 0, perPage: POOL_PER_PAGE, pool } : params);

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));

    const fail = (e: Error) => {
      if (ctrl.signal.aborted) return;
      setState({ items: [], pagination: {}, loading: false, error: e?.message || 'Erro ao carregar o catálogo.', complete: false });
    };

    if (!pool) {
      fetchCatalog(params, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setState({
            items: Array.isArray(res?.items) ? res.items : [],
            pagination: res?.pagination ?? {},
            loading: false,
            error: null,
            complete: false,
          });
        })
        .catch(fail);
      return () => ctrl.abort();
    }

    (async () => {
      const pages: Account[][] = [];
      let total: number | undefined;
      let more = true;
      for (let page = 1; page <= POOL_PAGES && more; page++) {
        const res = await fetchCatalog({ ...params, page, perPage: POOL_PER_PAGE }, ctrl.signal);
        if (ctrl.signal.aborted) return;
        const list = Array.isArray(res?.items) ? res.items : [];
        pages.push(list);
        if (typeof res?.pagination?.total === 'number') total = res.pagination.total;
        more = list.length > 0 && hasMoreAfter(res, page, POOL_PER_PAGE);
        // Mostra o que já chegou enquanto as próximas páginas carregam.
        setState({ items: mergeUnique(pages), pagination: { total }, loading: more && page < POOL_PAGES, error: null, complete: !more });
      }
    })().catch(fail);

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reloadKey]);

  return state;
}
