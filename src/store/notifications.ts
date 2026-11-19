import { create } from 'zustand';

import { errorMessage } from '@/api/client';
import { getInbox, markAllNotificationsRead, markNotificationRead, type AppNotificationDto } from '@/api/notifications';

const PAGE_SIZE = 20;

type NotificationsState = {
  items: AppNotificationDto[] | null;
  unreadCount: number;
  page: number;
  hasNext: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  /** First page + unread count (bell, inbox screen). Keeps the old list if it fails. */
  load: () => Promise<void>;
  loadMore: () => Promise<void>;
  markRead: (id: number) => void;
  markAllRead: () => void;
  /** A notification pushed over the WebSocket. */
  received: (n: AppNotificationDto, unreadCount: number) => void;
  /** Sign out. */
  clear: () => void;
};

const initial = { items: null, unreadCount: 0, page: 0, hasNext: false, loading: false, loadingMore: false, error: null };

/** In-app notifications of the signed-in customer / courier (GET /api/v1/notifications + live pushes). */
export const useNotifications = create<NotificationsState>((set, get) => ({
  ...initial,

  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      const inbox = await getInbox(0, PAGE_SIZE);
      set({
        items: inbox.notifications.items,
        unreadCount: inbox.unreadCount,
        page: 0,
        hasNext: inbox.notifications.hasNext,
        error: null,
      });
    } catch (e) {
      set({ error: errorMessage(e) });
    } finally {
      set({ loading: false });
    }
  },

  loadMore: async () => {
    const { hasNext, loadingMore, page, items } = get();
    if (!hasNext || loadingMore || !items) return;
    set({ loadingMore: true });
    try {
      const inbox = await getInbox(page + 1, PAGE_SIZE);
      const seen = new Set(get().items?.map((n) => n.id));
      set((s) => ({
        items: [...(s.items ?? []), ...inbox.notifications.items.filter((n) => !seen.has(n.id))],
        page: inbox.notifications.page,
        hasNext: inbox.notifications.hasNext,
        unreadCount: inbox.unreadCount,
      }));
    } catch {
      // keep what is shown
    } finally {
      set({ loadingMore: false });
    }
  },

  markRead: (id) => {
    const n = get().items?.find((x) => x.id === id);
    if (!n || n.read) return;
    // optimistic; the server is the truth on the next load
    set((s) => ({
      items: s.items?.map((x) => (x.id === id ? { ...x, read: true } : x)) ?? null,
      unreadCount: Math.max(0, s.unreadCount - 1),
    }));
    markNotificationRead(id).catch(() => get().load());
  },

  markAllRead: () => {
    if (get().unreadCount === 0) return;
    set((s) => ({ items: s.items?.map((x) => ({ ...x, read: true })) ?? null, unreadCount: 0 }));
    markAllNotificationsRead().catch(() => get().load());
  },

  received: (n, unreadCount) =>
    set((s) => ({
      items: s.items ? [n, ...s.items.filter((x) => x.id !== n.id)] : s.items,
      unreadCount,
    })),

  clear: () => set(initial),
}));
