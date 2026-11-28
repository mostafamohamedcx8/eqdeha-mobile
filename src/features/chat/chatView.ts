import type { ChatMessageDto } from '@/api/chat';
import { fileUrl } from '@/api/config';
import { timeText } from '@/features/orders/orderView';
import type { ChatMessage } from '@/mocks/types';

import type { PendingMessage } from './useOrderChat';

/** A bubble + the pending message behind it (for retry). */
export type ChatRow = { message: ChatMessage; pending?: PendingMessage; at: string };

/**
 * Chat lines that should read the final invoice again when they arrive (any invoice upload / final invoice line):
 * the in-chat final invoice card refreshes on it.
 */
export const finalInvoiceKey = (rows: ChatRow[]) => String(rows.filter((r) => r.message.invoiceId != null || r.message.link === 'final_invoice').length);

/** The newest "الفاتورة النهائية طلعت" line (shown open). */
export const latestFinalLine = (rows: ChatRow[]) => [...rows].reverse().find((r) => r.message.link === 'final_invoice')?.message.id ?? null;

/** Server messages (ascending) + my unconfirmed ones (at the end) → bubbles for <ChatBubble>. */
export function chatRows(messages: ChatMessageDto[], pending: PendingMessage[], myId: number | null, otherReadUpTo: number): ChatRow[] {
  const rows: ChatRow[] = messages.map((m) => {
    if (m.senderType === 'system' || m.senderId == null) {
      return {
        at: m.createdAt,
        message: { id: `s${m.id}`, from: 'system', text: `${m.body ?? ''} · ${timeText(m.createdAt)}`, invoiceId: m.invoiceId ?? undefined, link: m.link ?? undefined },
      };
    }
    const mine = m.senderId === myId;
    return {
      at: m.createdAt,
      message: {
        id: `m${m.id}`,
        from: mine ? 'me' : 'them',
        text: m.type === 'text' ? m.body ?? '' : undefined,
        image: m.type === 'image' ? fileUrl(m.imageUrl) ?? undefined : undefined,
        time: timeText(m.createdAt),
        status: mine ? (m.readAt || m.id <= otherReadUpTo ? 'read' : 'sent') : undefined,
      },
    };
  });
  for (const p of pending) {
    rows.push({
      at: p.createdAt,
      pending: p,
      message: { id: p.localId, from: 'me', text: p.body, image: p.uri, time: timeText(p.createdAt), status: p.state },
    });
  }
  return rows;
}
