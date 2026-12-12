import { useCallback, useEffect, useRef, useState } from 'react';

import { getShops, type Shop } from '@/api/catalog';
import { errorMessage } from '@/api/client';

const PAGE_SIZE = 20;
/** Wait this long after the last keystroke before searching on the server. */
const SEARCH_DEBOUNCE_MS = 350;

/** categoryId undefined = "الكل"; q = part of the shop name or street; managed = the restaurants list. */
export type ShopsFilter = { categoryId?: number; q: string; managed?: boolean };

type State = {
  items: Shop[] | null;
  totalItems: number;
  page: number;
  hasNext: boolean;
  loading: boolean;
  loadingMore: boolean;
  /** Arabic message of the last failed first-page load */
  error: string | null;
};

const initial: State = { items: null, totalItems: 0, page: 0, hasNext: false, loading: true, loadingMore: false, error: null };

/**
 * GET /api/v1/shops with the screen's filters. Reloads from page 0 whenever a filter changes
 * (search text debounced); `loadMore` fetches the next page. Answers of an older filter are ignored.
 */
export function useShops({ categoryId, q, managed = false }: ShopsFilter) {
  const [state, setState] = useState<State>(initial);
  const [query, setQuery] = useState(q.trim());
  const request = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q]);

  const fetchPage = useCallback(
    async (page: number) => {
      const id = ++request.current;
      setState((s) => (page === 0 ? { ...s, loading: true, error: null } : { ...s, loadingMore: true }));
      try {
        const res = await getShops({ categoryId, q: query || undefined, page, size: PAGE_SIZE, managed });
        if (id !== request.current) return;
        setState((s) => ({
          items: page === 0 ? res.items : [...(s.items ?? []), ...res.items.filter((n) => !s.items?.some((o) => o.id === n.id))],
          totalItems: res.totalItems,
          page: res.page,
          hasNext: res.hasNext,
          loading: false,
          loadingMore: false,
          error: null,
        }));
      } catch (e) {
        if (id !== request.current) return;
        // a failed next page keeps what is on screen; a failed first page shows the error
        setState((s) => (page === 0 ? { ...s, items: null, loading: false, error: errorMessage(e) } : { ...s, loadingMore: false }));
      }
    },
    [categoryId, query, managed],
  );

  useEffect(() => {
    fetchPage(0);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (state.hasNext && !state.loading && !state.loadingMore) fetchPage(state.page + 1);
  }, [fetchPage, state.hasNext, state.loading, state.loadingMore, state.page]);

  const reload = useCallback(() => fetchPage(0), [fetchPage]);

  return { ...state, loadMore, reload };
}
