import type { PageResponse } from './catalog';
import { api } from './client';

/** How to reach support / file a complaint (GET /api/v1/support, public). `phone` = "01227466315", "" when not set. */
export type SupportInfo = { phone: string };

export async function getSupport(): Promise<SupportInfo> {
  const { data } = await api.get<SupportInfo>('/api/v1/support');
  return data;
}

/* ---------------------------------------------------------------- support chat (complaints) */

/** What went wrong (customer side of POST /orders/{id}/problems). */
export type ProblemType = 'MISSING_ITEMS' | 'WRONG_ITEMS' | 'COURIER_LATE' | 'COURIER_BEHAVIOR' | 'OTHER';

/** One line of the support chat: mine, or a reply from support. */
export type SupportMessage = { id: number; from: 'me' | 'support'; body: string; at: string };

export type TicketStatus = 'new' | 'in_progress' | 'closed';

/**
 * A complaint = one conversation with support about one order. `note` (+ `photoUrl`) = my first message;
 * `messages` = replies + my later messages, oldest first (empty in the list, see `lastMessage`).
 * Closed: `resolutionNote` = what support did; no more messages.
 */
export type SupportTicket = {
  id: number;
  orderId: number;
  orderNumber: string | null;
  /** lower-case problem type, e.g. "missing_items" */
  type: string;
  note: string | null;
  photoUrl: string | null;
  status: TicketStatus;
  resolutionNote: string | null;
  lastMessage: SupportMessage | null;
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
};

/**
 * Start a conversation: a problem report on my order (allowed from acceptance until 48 h after delivery, else
 * 409 PROBLEM_NOT_ALLOWED). Returns the new complaint's id.
 */
export async function reportProblem(orderId: number, type: ProblemType, note: string): Promise<{ id: number }> {
  const { data } = await api.post<{ id: number }>(`/api/v1/orders/${orderId}/problems`, { type, note });
  return data;
}

/** My conversations, newest activity first. */
export async function listTickets(page = 0, size = 20): Promise<PageResponse<SupportTicket>> {
  const { data } = await api.get<PageResponse<SupportTicket>>('/api/v1/support/tickets', { params: { page, size } });
  return data;
}

export async function getTicket(id: number): Promise<SupportTicket> {
  const { data } = await api.get<SupportTicket>(`/api/v1/support/tickets/${id}`);
  return data;
}

/** Write again while it is open (closed → 409 COMPLAINT_CLOSED). Returns the whole conversation. */
export async function sendTicketMessage(id: number, body: string): Promise<SupportTicket> {
  const { data } = await api.post<SupportTicket>(`/api/v1/support/tickets/${id}/messages`, { body });
  return data;
}
