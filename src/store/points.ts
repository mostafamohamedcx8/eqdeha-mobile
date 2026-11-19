import { create } from 'zustand';

import { errorMessage } from '@/api/client';
import { getPointsHistory, getPointsSummary, redeemPoints, type PointsHistoryItem, type PointsSummary, type RedeemResult } from '@/api/points';

const PAGE_SIZE = 20;

type PointsState = {
  summary: PointsSummary | null;
  history: PointsHistoryItem[] | null;
  page: number;
  hasNext: boolean;
  loading: boolean;
  loadingMore: boolean;
  redeeming: boolean;
  error: string | null;
  /** Summary + first history page (points screens). */
  load: () => Promise<void>;
  /** Summary only (home / account points chip). */
  loadSummary: () => Promise<void>;
  loadMore: () => Promise<void>;
  /** POST /points/redeem, then reload. Throws the ApiError (e.g. NOT_ENOUGH_POINTS). */
  redeem: () => Promise<RedeemResult>;
  clear: () => void;
};

const initial = { summary: null, history: null, page: 0, hasNext: false, loading: false, loadingMore: false, redeeming: false, error: null };

/** The signed-in customer's / courier's points (GET /api/v1/points + /history). */
export const usePoints = create<PointsState>((set, get) => ({
  ...initial,

  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      const [summary, page] = await Promise.all([getPointsSummary(), getPointsHistory(0, PAGE_SIZE)]);
      set({ summary, history: page.items, page: 0, hasNext: page.hasNext, error: null });
    } catch (e) {
      set({ error: errorMessage(e) });
    } finally {
      set({ loading: false });
    }
  },

  loadSummary: async () => {
    try {
      set({ summary: await getPointsSummary() });
    } catch {
      // keep the last value on screen
    }
  },

  loadMore: async () => {
    const { hasNext, loadingMore, page, history } = get();
    if (!hasNext || loadingMore || !history) return;
    set({ loadingMore: true });
    try {
      const next = await getPointsHistory(page + 1, PAGE_SIZE);
      const seen = new Set(history.map((h) => h.id));
      set((s) => ({ history: [...(s.history ?? []), ...next.items.filter((h) => !seen.has(h.id))], page: next.page, hasNext: next.hasNext }));
    } catch {
      // keep what is shown
    } finally {
      set({ loadingMore: false });
    }
  },

  redeem: async () => {
    set({ redeeming: true });
    try {
      const r = await redeemPoints();
      await get().load();
      return r;
    } finally {
      set({ redeeming: false });
    }
  },

  clear: () => set(initial),
}));
