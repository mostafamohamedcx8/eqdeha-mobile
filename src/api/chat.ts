import { api } from './client';
import { appendImage, multipart } from './multipart';

/*
 * Order chat (/api/v1/orders/{id}/messages/**) — mirrors the backend ChatDtos. Only the order's customer and its
 * CURRENT courier; sending is allowed accepted…to_customer (or while a problem report is open), else 409 CHAT_CLOSED.
 */

export type ChatMessageDto = {
  id: number;
  orderId: number;
  type: 'text' | 'image' | 'system';
  senderType: 'customer' | 'courier' | 'system';
  /** null for system lines */
  senderId: number | null;
  body: string | null;
  /** relative path — use fileUrl() */
  imageUrl: string | null;
  /** a system line about an invoice ("المندوب رفع الفاتورة الأولى…") → tapping it opens that invoice */
  invoiceId?: number | null;
  /** a system line that opens a screen: 'final_invoice' = "الفاتورة النهائية طلعت" */
  link?: 'final_invoice' | null;
  createdAt: string;
  /** the other side fetched it */
  deliveredAt: string | null;
  /** the other side read it */
  readAt: string | null;
};

export type MessagePage = { items: ChatMessageDto[]; hasMore: boolean; nextBefore: number | null };

/** WebSocket `/user/topic/orders/{id}/chat`. */
export type ChatSocketMessage = {
  event: 'MESSAGE' | 'READ' | 'TYPING';
  orderId: number;
  message: ChatMessageDto | null;
  readerId: number | null;
  lastMessageId: number | null;
  userId: number | null;
  senderType: string | null;
  at: string;
};

/** Newest first; `before` = cursor (a message id) for older pages. Also marks the other side's messages delivered. */
export async function getMessages(orderId: number, before?: number | null, size = 30): Promise<MessagePage> {
  const { data } = await api.get<MessagePage>(`/api/v1/orders/${orderId}/messages`, { params: { before: before ?? undefined, size } });
  return data;
}

export async function sendText(orderId: number, body: string): Promise<ChatMessageDto> {
  const { data } = await api.post<ChatMessageDto>(`/api/v1/orders/${orderId}/messages`, { body });
  return data;
}

export async function sendImage(orderId: number, uri: string): Promise<ChatMessageDto> {
  const form = new FormData();
  await appendImage(form, 'photo', uri);
  const { data } = await api.post<ChatMessageDto>(`/api/v1/orders/${orderId}/messages/image`, form, { ...multipart(), timeout: 60_000 });
  return data;
}

/** Everything up to `lastMessageId` from the other side is read. Returns what is still unread. */
export async function markRead(orderId: number, lastMessageId: number): Promise<number> {
  const { data } = await api.post<{ unread: number }>(`/api/v1/orders/${orderId}/messages/read`, { lastMessageId });
  return data.unread;
}

export async function getUnreadCount(orderId: number): Promise<number> {
  const { data } = await api.get<{ unread: number }>(`/api/v1/orders/${orderId}/messages/unread-count`);
  return data.unread;
}
