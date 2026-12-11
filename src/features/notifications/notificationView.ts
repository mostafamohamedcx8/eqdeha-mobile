import type { Href } from 'expo-router';

import type { AppNotificationDto } from '@/api/notifications';
import type { NotificationKind } from '@/mocks/types';
import { ar } from '@/utils/format';

/** Icon style (NOTIFICATION_KINDS) of each backend notification type. */
const KIND: Record<string, NotificationKind> = {
  invoice_created: 'invoice',
  invoice_replaced: 'invoice',
  final_invoice_ready: 'invoice',
  final_invoice_updated: 'invoice',
  chat_message: 'chat',
  payment_reported_no_proof: 'money',
  cash_chosen: 'money',
  offer_received: 'offer',
  offer_accepted: 'order',
  offer_rejected: 'cancel',
  order_new: 'order',
  order_accepted: 'order',
  order_to_shop: 'order',
  order_buying: 'order',
  order_picked_up: 'order',
  order_to_customer: 'order',
  order_delivered: 'order',
  order_cancelled: 'cancel',
  order_expired: 'cancel',
  order_courier_cancelled: 'cancel',
  problem_reported_by_courier: 'cancel',
  problem_reported_by_customer: 'cancel',
  rating_received: 'money',
  courier_debt_limit: 'money',
  debt_reminder: 'money',
  commission_payment_confirmed: 'money',
  commission_payment_rejected: 'cancel',
  payment_reported: 'money',
  offer_places: 'offer',
  offer_updated: 'offer',
  offer_places_updated: 'offer',
  order_received: 'order',
  courier_approved: 'order',
  courier_needs_fix: 'pending',
  courier_rejected: 'cancel',
  complaint_reply: 'chat',
  complaint_closed: 'order',
  // dashboard shop orders
  shop_accepted: 'order',
  shop_accepted_transfer: 'money',
  shop_paid: 'order',
  order_released: 'order',
  shop_rejected: 'cancel',
  shop_timeout: 'cancel',
  shop_payment_timeout: 'cancel',
};

export const notificationKind = (type: string): NotificationKind => KIND[type] ?? 'pending';

/** Where tapping the notification goes (null = nowhere to go). */
export function notificationTarget(n: AppNotificationDto, role: 'customer' | 'courier'): Href | null {
  const id = n.linkType === 'order' && n.linkId != null ? String(n.linkId) : null;
  // support replied to / closed my complaint → that conversation (customer screens only for now)
  if (n.linkType === 'complaint' && n.linkId != null)
    return role === 'customer' ? { pathname: '/support-ticket', params: { id: String(n.linkId) } } : null;
  if (role === 'courier') {
    if (['courier_debt_limit', 'debt_reminder', 'commission_payment_confirmed', 'commission_payment_rejected'].includes(n.type)) return '/courier-wallet';
    if (
      id &&
      ['offer_accepted', 'problem_reported_by_customer', 'payment_reported', 'payment_reported_no_proof', 'cash_chosen', 'chat_message'].includes(n.type)
    )
      return { pathname: '/courier-chat', params: { id } };
    return '/courier-home'; // order_new and the rest: the available orders
  }
  if (!id) return null;
  switch (n.type) {
    case 'offer_received':
    case 'offer_places':
    case 'offer_updated':
    case 'offer_places_updated':
      return { pathname: '/offers', params: { id } };
    case 'order_delivered':
      return { pathname: '/delivered', params: { id } };
    case 'chat_message':
      return { pathname: '/chat', params: { id } };
    case 'final_invoice_ready':
    case 'final_invoice_updated':
      return { pathname: '/final-invoice', params: { id } };
    default:
      // tracking moves on by itself to offers / delivered / the ended notice
      return { pathname: '/tracking', params: { id } };
  }
}

/** "دلوقتي" / "من ٣ دقايق" / "من ساعتين" / "أمس" / "٣ نوفمبر" */
export function agoText(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'دلوقتي';
  if (min === 1) return 'من دقيقة';
  if (min < 60) return `من ${ar(min)} ${min <= 10 ? 'دقايق' : 'دقيقة'}`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : `من ${ar(h)} ساعات`;
  if (h < 48) return 'أمس';
  const d = new Date(iso);
  const months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  return `${ar(d.getDate())} ${months[d.getMonth()]}`;
}
