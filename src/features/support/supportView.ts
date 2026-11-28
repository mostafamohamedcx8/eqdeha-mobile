import type { CustomerOrder } from '@/api/orders';
import type { ProblemType, TicketStatus } from '@/api/support';
import type { PillTone } from '@/components/ui';

/** Problem types the customer can pick, in this order. */
export const PROBLEM_TYPES: { value: ProblemType; label: string }[] = [
  { value: 'MISSING_ITEMS', label: 'حاجات ناقصة' },
  { value: 'WRONG_ITEMS', label: 'حاجات غلط' },
  { value: 'COURIER_LATE', label: 'المندوب اتأخر' },
  { value: 'COURIER_BEHAVIOR', label: 'تعامل المندوب' },
  { value: 'OTHER', label: 'حاجة تانية' },
];

/** "missing_items" (from the API) → "حاجات ناقصة" */
export function problemLabel(type: string): string {
  return PROBLEM_TYPES.find((t) => t.value === type.toUpperCase())?.label ?? 'شكوى';
}

export const TICKET_STATUS: Record<TicketStatus, { label: string; tone: PillTone }> = {
  new: { label: 'وصلت للدعم', tone: 'warning' },
  in_progress: { label: 'الدعم شغال عليها', tone: 'primary' },
  closed: { label: 'اتقفلت', tone: 'success' },
};

/**
 * Orders a complaint can be about: the server allows from acceptance until 48 h after delivery
 * (PROBLEM_NOT_ALLOWED otherwise), so searching / cancelled / expired ones are left out here.
 */
export function canComplainAbout(o: CustomerOrder): boolean {
  if (['new', 'cancelled', 'expired'].includes(o.status)) return false;
  if (o.status !== 'delivered' && o.status !== 'closed') return true;
  const at = o.deliveredAt ? new Date(o.deliveredAt).getTime() : 0;
  return Date.now() - at < 48 * 3_600_000;
}

/** Short title of an order for the picker: its shops, or what was asked for. */
export function orderTitle(o: CustomerOrder): string {
  if (o.type === 'shops') return o.stops.map((s) => s.shopName).join(' + ');
  return o.description?.trim() || (o.voiceNote ? 'طلب بالصوت' : 'اطلب أي حاجة');
}
