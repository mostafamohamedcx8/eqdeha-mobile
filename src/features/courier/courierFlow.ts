import type { CourierOrder } from '@/api/courier';
import { arriveAtPickup, arriveAtStop, headToCustomer, pickupOrder, startOrder } from '@/api/courier';
import type { Invoice } from '@/api/orders';
import { placeName } from '@/features/orders/orderView';
import { ar } from '@/utils/format';
import { getMyLocation } from '@/utils/location';

/**
 * The courier's next action on an order (27-CChat footer), worked out from the order status, its stops and the
 * active invoices — the backend decides what is allowed, this only picks the button.
 */
export type NextStep =
  | { kind: 'call'; label: string; run: () => Promise<CourierOrder> }
  | { kind: 'invoice'; label: string; stopId: number | null; placeNo?: number }
  /** several shops left and none reached yet: the courier says which one they reached (any order) */
  | { kind: 'choose'; label: string; stops: { id: number; name: string; run: () => Promise<CourierOrder> }[] }
  | { kind: 'deliver'; label: string }
  | { kind: 'none' };

/** Pickup, then straight to "in the way to the customer" (two backend steps, one button). */
async function pickupAndGo(id: number): Promise<CourierOrder> {
  const at = await getMyLocation({ silent: true });
  await pickupOrder(id, at);
  return headToCustomer(id);
}

/**
 * The restaurants (dashboard shops) of an order: they prepare and invoice themselves. Old servers sent no per-stop
 * flag: then every stop of a restaurant order is one.
 */
export const restaurantStops = (o: CourierOrder) => (o.shop ? o.stops.filter((s) => s.managed !== false) : []);

/** Shops without an invoice yet. */
const remainingStops = (o: CourierOrder, invoices: Invoice[]) => {
  const invoiced = new Set(invoices.map((i) => i.stopId));
  return o.stops.filter((s) => !invoiced.has(s.id));
};

/**
 * The shop the courier is working on: the one they tapped (`chosenStopId`), else the one they already arrived at,
 * else the only one left. Null = they haven't picked yet (several left) or every shop is invoiced.
 * The customer's list order never decides it.
 */
export function nextStop(o: CourierOrder, invoices: Invoice[], chosenStopId?: number | null): CourierOrder['stops'][number] | null {
  const remaining = remainingStops(o, invoices);
  return (
    remaining.find((s) => s.id === chosenStopId) ??
    remaining.find((s) => s.status === 'arrived') ??
    (remaining.length === 1 ? remaining[0] : null)
  );
}

export function nextStep(o: CourierOrder, invoices: Invoice[], chosenStopId?: number | null): NextStep {
  const shops = o.type === 'shops';
  switch (o.status) {
    case 'accepted': {
      // several shops: no shop named — the courier decides where to go first
      const only = shops && o.stops.length === 1 ? o.stops[0] : null;
      const label = !shops ? 'يلا، في الطريق لمكان الشراء' : only ? `يلا، في الطريق لـ ${only.shopName}` : 'يلا، ابدأ المشوار';
      return { kind: 'call', label, run: () => startOrder(o.id) };
    }
    case 'to_shop':
    case 'buying': {
      if (!shops) {
        if (o.status === 'to_shop') return { kind: 'call', label: 'وصلت مكان الشراء', run: () => arriveAtPickup(o.id) };
        // one invoice per place (1..placesCount)
        const places = o.placesCount ?? 1;
        const done = new Set(invoices.map((i) => i.placeNo ?? 1));
        const missing = Array.from({ length: places }, (_, k) => k + 1).filter((p) => !done.has(p));
        if (!missing.length) return { kind: 'call', label: 'استلمت الحاجة · في الطريق للعميل', run: () => pickupAndGo(o.id) };
        const p = missing[0];
        const label = places > 1 ? `صوّر واعمل فاتورة ${placeName(p, places)} (${ar(p)} من ${ar(places)})` : 'صوّر واعمل الفاتورة';
        return { kind: 'invoice', label, stopId: null, placeNo: p };
      }
      // restaurant (dashboard shop): it already made its invoice. A normal shop of the same order is bought as
      // usual (below); once nothing is left to invoice: arrive, take the food, go
      if (o.shop && !remainingStops(o, invoices).length) {
        const restaurants = restaurantStops(o);
        const names = restaurants.map((s) => s.shopName).join(' و') || 'المحل';
        const mixed = o.stops.length > restaurants.length;
        const first = restaurants[0];
        if (o.status === 'to_shop' && first) return { kind: 'call', label: `وصلت ${first.shopName}`, run: () => arriveAtStop(o.id, first.id) };
        const paid = restaurants.length > 0 && restaurants.every((s) => (s.shop ?? o.shop)?.itemsPaidToShop);
        const what = mixed ? 'كل الحاجة' : 'الأوردر';
        const label = paid
          ? `استلمت ${what} (أكل ${names} مدفوع) · في الطريق للعميل`
          : `دفعت لـ${names} واستلمت ${what} · في الطريق للعميل`;
        return { kind: 'call', label, run: () => pickupAndGo(o.id) };
      }
      const remaining = remainingStops(o, invoices);
      if (!remaining.length) return { kind: 'call', label: 'استلمت كل الحاجة · في الطريق للعميل', run: () => pickupAndGo(o.id) };
      const next = nextStop(o, invoices, chosenStopId);
      if (!next) {
        return {
          kind: 'choose',
          label: 'وصلت أنهي محل؟ (بالترتيب اللي يريحك)',
          stops: remaining.map((s) => ({ id: s.id, name: s.shopName, run: () => arriveAtStop(o.id, s.id) })),
        };
      }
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
