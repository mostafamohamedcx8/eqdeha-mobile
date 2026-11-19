import type { CourierOrder } from '@/api/courier';
import { arriveAtPickup, arriveAtStop, headToCustomer, pickupOrder, startOrder } from '@/api/courier';
import type { Invoice } from '@/api/orders';
import { getMyLocation } from '@/utils/location';

/**
 * The courier's next action on an order (27-CChat footer), worked out from the order status, its stops and the
 * active invoices — the backend decides what is allowed, this only picks the button.
 */
export type NextStep =
  | { kind: 'call'; label: string; run: () => Promise<CourierOrder> }
  | { kind: 'invoice'; label: string; stopId: number | null }
  | { kind: 'deliver'; label: string }
  | { kind: 'none' };

/** Pickup, then straight to "in the way to the customer" (two backend steps, one button). */
async function pickupAndGo(id: number): Promise<CourierOrder> {
  const at = await getMyLocation({ silent: true });
  await pickupOrder(id, at);
  return headToCustomer(id);
}

export function nextStep(o: CourierOrder, invoices: Invoice[]): NextStep {
  const shops = o.type === 'shops';
  switch (o.status) {
    case 'accepted':
      return { kind: 'call', label: shops ? `يلا، في الطريق لـ ${o.stops[0]?.shopName ?? 'المحل'}` : 'يلا، في الطريق لمكان الشراء', run: () => startOrder(o.id) };
    case 'to_shop':
    case 'buying': {
      if (!shops) {
        if (o.status === 'to_shop') return { kind: 'call', label: 'وصلت مكان الشراء', run: () => arriveAtPickup(o.id) };
        if (!invoices.length) return { kind: 'invoice', label: 'صوّر واعمل الفاتورة', stopId: null };
        return { kind: 'call', label: 'استلمت الحاجة · في الطريق للعميل', run: () => pickupAndGo(o.id) };
      }
      const invoiced = new Set(invoices.map((i) => i.stopId));
      const next = o.stops.find((s) => !invoiced.has(s.id));
      if (!next) return { kind: 'call', label: 'استلمت كل الحاجة · في الطريق للعميل', run: () => pickupAndGo(o.id) };
      if (next.status === 'pending') return { kind: 'call', label: `وصلت ${next.shopName}`, run: () => arriveAtStop(o.id, next.id) };
      return { kind: 'invoice', label: `صوّر واعمل فاتورة ${next.shopName}`, stopId: next.id };
    }
    case 'picked_up':
      return { kind: 'call', label: 'في الطريق للعميل', run: () => headToCustomer(o.id) };
    case 'to_customer':
      return { kind: 'deliver', label: 'وصلت للعميل · سلّم وحصّل' };
    default:
      return { kind: 'none' };
  }
}

/** Header status line. */
export function courierStatusText(o: CourierOrder, invoices: Invoice[]): string {
  switch (o.status) {
    case 'accepted':
      return 'قبلت الأوردر';
    case 'to_shop':
      return o.type === 'shops' ? 'في الطريق للمحل' : 'في الطريق لمكان الشراء';
    case 'buying': {
      const at = o.stops.find((s) => s.status === 'arrived' && !invoices.some((i) => i.stopId === s.id));
      return at ? `في ${at.shopName}` : 'بيشتري';
    }
    case 'picked_up':
      return 'استلم الحاجة';
    case 'to_customer':
      return 'في الطريق للعميل';
    case 'delivered':
    case 'closed':
      return 'اتسلّم';
    case 'cancelled':
      return 'اتلغى';
    default:
      return '';
  }
}

/** 5-segment progress bar in the 27-CChat header. */
export const PROGRESS_INDEX: Partial<Record<CourierOrder['status'], number>> = {
  accepted: 0,
  to_shop: 1,
  buying: 2,
  picked_up: 3,
  to_customer: 4,
  delivered: 5,
};

/** Order statuses the courier still works on. */
export const COURIER_ACTIVE = ['accepted', 'to_shop', 'buying', 'picked_up', 'to_customer'] as const;
/** Before pickup: holding one of these blocks accepting another order (COURIER_BUSY). */
export const BEFORE_PICKUP = ['accepted', 'to_shop', 'buying'] as const;

export const isCourierActive = (s: CourierOrder['status']) => (COURIER_ACTIVE as readonly string[]).includes(s);
export const isBeforePickup = (s: CourierOrder['status']) => (BEFORE_PICKUP as readonly string[]).includes(s);
