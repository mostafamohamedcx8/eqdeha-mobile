import type { PageResponse } from './catalog';
import { api } from './client';

/** backend NotificationResponse — title/body already in Egyptian Arabic. */
export type AppNotificationDto = {
  id: number;
  /** e.g. order_accepted, invoice_created, offer_received, courier_debt_limit … */
  type: string;
  title: string;
  body: string;
  /** 'order' (linkId = order id), 'courier_application', or null */
  linkType: string | null;
  linkId: number | null;
  read: boolean;
  createdAt: string;
};

export type Inbox = { notifications: PageResponse<AppNotificationDto>; unreadCount: number };

/** WebSocket `/user/queue/notifications`. */
export type NotificationSocketMessage = { event: 'NOTIFICATION'; notification: AppNotificationDto; unreadCount: number; at: string };

/** Newest first + how many are unread. */
export async function getInbox(page = 0, size = 20): Promise<Inbox> {
  const { data } = await api.get<Inbox>('/api/v1/notifications', { params: { page, size } });
  return data;
}

export async function markNotificationRead(id: number): Promise<AppNotificationDto> {
  const { data } = await api.post<AppNotificationDto>(`/api/v1/notifications/${id}/read`);
  return data;
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.post('/api/v1/notifications/read-all');
}
