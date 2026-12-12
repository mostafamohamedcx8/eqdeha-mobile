import type { AssignedCourier, CourierPublic, CustomerOrder, OrderStatus, RatingTag, WalletType } from '@/api/orders';
import { stopActive } from '@/api/orders';
import type { CourierOrder } from '@/api/courier';
import { fileUrl } from '@/api/config';
import { colors } from '@/theme';
import { ar, money } from '@/utils/format';
import { formatLocalPhone } from '@/utils/phone';

/* What the order screens show, computed from the backend's CustomerOrder. */

export const VEHICLE_LABEL: Record<string, string> = {
  motorcycle: 'موتوسيكل',
  scooter: 'سكوتر',
  bicycle: 'عجلة',
  car: 'عربية',
};

export const WALLET_LABEL: Record<WalletType, string> = { vodafone_cash: 'فودافون كاش', instapay: 'إنستاباي' };

/** Statuses while a courier works on the order (or it's still looking for one). */
export const ACTIVE_STATUSES: OrderStatus[] = ['shop_pending', 'preparing', 'new', 'accepted', 'to_shop', 'buying', 'picked_up', 'to_customer'];
export const isActive = (s: OrderStatus) => ACTIVE_STATUSES.includes(s);
export const isDone = (s: OrderStatus) => s === 'delivered' || s === 'closed';
export const isEnded = (s: OrderStatus) => s === 'cancelled' || s === 'expired';

/** "EQ-000042" → "#٤٢" */
export function orderLabel(orderNumber: string | null | undefined, id?: number): string {
  const digits = orderNumber?.replace(/\D/g, '').replace(/^0+/, '');
  return `#${ar(digits || id || '')}`;
}

/** ISO instant → "٢:٣٠ م" (device clock = Egypt). */
export function timeText(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${ar(h % 12 || 12)}:${ar(m)} ${h < 12 ? 'ص' : 'م'}`;
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** ISO instant → "٦ نوفمبر ٢٠٢٦" */
export function dateText(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${ar(d.getDate())} ${MONTHS[d.getMonth()]} ${ar(d.getFullYear())}`;
}

/** "النهارده ٢:٣٠ م" / "أمس ٨:٢٠ م" / "٣ نوفمبر" */
export function whenText(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round(
    (new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      86_400_000,
  );
  if (days === 0) return `النهارده ${timeText(iso)}`;
  if (days === 1) return `أمس ${timeText(iso)}`;
  return `${ar(d.getDate())} ${MONTHS[d.getMonth()]}`;
}

/** "محل واحد" / "محلين" / "٣ محلات" */
export function shopsWord(n: number) {
  if (n === 1) return 'محل واحد';
  if (n === 2) return 'محلين';
  return `${ar(n)} محلات`;
}

/* ---------------------------------------------------------------- courier */

const AVATAR_TONES = [
  { bg: '#E1EEF0', fg: '#0F4C5C' },
  { bg: '#FFF1CC', fg: '#8A5A00' },
  { bg: '#EEEDFE', fg: '#534AB7' },
  { bg: '#DDF1EE', fg: '#1B6B61' },
];

export type CourierView = {
  id: number;
  name: string;
  firstName: string;
  initial: string;
  photo: string | null;
  avatarBg: string;
  avatarFg: string;
  rating: number;
  ratingCount: number;
  /** "موتوسيكل أحمر" */
  vehicle: string;
  /** only for the customer's own in-progress order */
  wallet: { type: WalletType; label: string; number: string } | null;
};

export function courierView(c: AssignedCourier | CourierPublic): CourierView {
  const tone = AVATAR_TONES[c.id % AVATAR_TONES.length];
  const vehicle = [c.vehicleType ? VEHICLE_LABEL[c.vehicleType] ?? '' : '', c.vehicleColor ?? ''].filter(Boolean).join(' ');
  const w = 'walletType' in c && c.walletType && c.walletNumber ? { type: c.walletType, label: WALLET_LABEL[c.walletType], number: c.walletNumber } : null;
  return {
    id: c.id,
    name: c.name,
    firstName: c.name.split(' ')[0] ?? c.name,
    initial: c.name.trim().charAt(0),
    photo: fileUrl(c.photoUrl),
    avatarBg: tone.bg,
    avatarFg: tone.fg,
    rating: c.ratingAvg ?? 0,
    ratingCount: c.ratingCount,
    vehicle: vehicle || 'مندوب',
    wallet: w,
  };
}

/** "١٢ تقييم" / "لسه جديد" */
export const ratingsText = (count: number) => (count > 0 ? `${ar(count)} تقييم` : 'لسه جديد');

/* ---------------------------------------------------------------- tracking */

/** 12-Tracking timeline; `current` = index of the step in progress (steps.length = all done). */
export function trackingSteps(o: CustomerOrder): { steps: { title: string; subtitle?: string }[]; current: number } {
  const shops = o.type === 'shops';
  const firstShop = o.stops[0]?.shopName;
  const steps = [
    { title: 'المندوب قبل الأوردر', subtitle: timeText(o.acceptedAt) },
    {
      title: shops ? 'في الطريق للمحلات' : 'في الطريق لمكان الشراء',
      subtitle: shops && firstShop ? `رايح ${firstShop}` : o.pickup?.address ?? undefined,
    },
    { title: 'بيشتري ويبعت الفواتير', subtitle: shops ? 'هتوصلك فاتورة كل محل أول بأول' : 'هتوصلك الفاتورة أول ما يشتري' },
    { title: 'في الطريق ليك', subtitle: o.pickedUpAt ? `استلم الحاجة ${timeText(o.pickedUpAt)}` : undefined },
    { title: 'تم التسليم', subtitle: o.deliveredAt ? timeText(o.deliveredAt) : 'وبعدها الدفع والتقييم' },
  ];
  if (o.shop) return shopTrackingSteps(o);
  const current: Record<OrderStatus, number> = {
    shop_pending: 0,
    preparing: 0,
    new: 0,
    accepted: 1,
    to_shop: 1,
    buying: 2,
    picked_up: 3,
    to_customer: 3,
    delivered: 5,
    closed: 5,
    cancelled: 0,
    expired: 0,
  };
  return { steps, current: current[o.status] };
}

/** Header subtitle of 12-Tracking. */
export function trackingSubtitle(o: CustomerOrder): string {
  switch (o.status) {
    case 'shop_pending':
      return 'مستني المحل يوافق على طلبك';
    case 'preparing':
      return o.shop?.readyAt ? 'المحل بيحضّر طلبك' : 'حوّل تمن الأكل للمحل عشان يبدأ يحضّر';
    case 'new':
      return 'بندوّر على مندوب قريب';
    case 'accepted':
      return 'المندوب قبل الأوردر';
    case 'to_shop':
      return o.type === 'shops' ? 'المندوب في الطريق للمحل' : 'المندوب في الطريق لمكان الشراء';
    case 'buying':
      return o.type === 'shops' ? 'المندوب بيشتري من المحلات' : 'المندوب بيشتري طلبك';
    case 'picked_up':
    case 'to_customer':
      return 'المندوب في الطريق ليك';
    case 'delivered':
    case 'closed':
      return 'الأوردر اتسلّم';
    case 'cancelled':
      return 'الأوردر اتلغى';
    case 'expired':
      return 'محدش من المناديب قبل الأوردر';
  }
}

/* ---------------------------------------------------------------- history (20-Orders) */

export type HistoryTab = 'now' | 'past' | 'cancel';
export type HistoryTone = 'primary' | 'warning' | 'success' | 'danger';
export type HistoryAction = { label: string; kind: 'tracking' | 'offers' | 'chat' | 'final' | 'rate' | 'reorder' | 'invoice' | 'open' };

export type HistoryItem = {
  id: number;
  tab: HistoryTab;
  type: CustomerOrder['type'];
  number: string;
  date: string;
  title: string;
  detail: string;
  tone: HistoryTone;
  statusLabel: string;
  totalLabel: string;
  total: number;
  shopIds: number[];
  /** none = no button (e.g. a courier's cancelled order) */
  primary?: HistoryAction;
  secondary?: HistoryAction;
};

export const HISTORY_TONE_STYLE: Record<HistoryTone, { iconBg: string; iconFg: string }> = {
  primary: { iconBg: '#E1EEF0', iconFg: colors.primary },
  warning: { iconBg: '#FFF1CC', iconFg: '#8A5A00' },
  success: { iconBg: '#F1EFE8', iconFg: '#5B6770' },
  danger: { iconBg: '#FBE3E4', iconFg: '#A32D2D' },
};

const CANCELLED_BY: Record<string, string> = {
  customer: 'إنت لغيته',
  courier: 'المندوب لغاه',
  admin: 'الدعم لغاه',
  system: 'اتلغى أوتوماتيك',
  shop: 'المحل رفضه',
};

/** How the orders list shows one order. `rateable` = it's in the backend's `unrated=true` list. */
export function historyItem(o: CustomerOrder, rateable: boolean): HistoryItem {
  const shops = o.type === 'shops';
  const n = o.stops.length;
  const title = shops ? `من المحلات · ${shopsWord(n)}` : 'أي حاجة';
  const what = shops ? o.stops.map((s) => s.shopName).join('، ') : o.description ?? '';
  const courier = o.courier ? `المندوب ${o.courier.name.split(' ')[0]}` : '';
  const base = { id: o.id, type: o.type, number: orderLabel(o.orderNumber, o.id), date: whenText(o.createdAt), title, shopIds: o.stops.map((s) => s.shopId) };
  const tracking: HistoryAction = { label: 'تابع الأوردر', kind: 'tracking' };

  if (isEnded(o.status)) {
    const why = o.status === 'expired' ? 'محدش من المناديب قبله' : CANCELLED_BY[o.cancelledBy ?? 'system'];
    const reason = o.cancelReason ? ` · السبب: ${o.cancelReason}` : '';
    return {
      ...base,
      tab: 'cancel',
      detail: `${what} · ${why}${reason}`,
      tone: 'danger',
      statusLabel: o.status === 'expired' ? 'انتهى' : 'ملغي',
      totalLabel: 'اتدفع',
      total: 0,
      primary: { label: 'اطلب تاني', kind: 'reorder' },
    };
  }

  if (isDone(o.status)) {
    const unrated = rateable && !o.ratedAt;
    return {
      ...base,
      tab: 'past',
      detail: [what, courier, unrated ? 'لسه مقيّمتوش' : ''].filter(Boolean).join(' · '),
      tone: 'success',
      statusLabel: 'اتسلّم',
      totalLabel: 'التوصيل',
      total: o.deliveryFee ?? 0,
      primary: unrated ? { label: 'قيّم المندوب', kind: 'rate' } : shops ? { label: 'اطلب تاني', kind: 'reorder' } : { label: 'الفاتورة', kind: 'final' },
      secondary: unrated || shops ? { label: 'الفاتورة', kind: 'final' } : undefined,
    };
  }

  // active
  if (o.status === 'shop_pending' || o.status === 'preparing') {
    const waitingMoney = o.status === 'preparing' && !o.shop?.readyAt;
    return {
      ...base,
      tab: 'now',
      detail: `${what} · ${trackingSubtitle(o)}`,
      tone: 'warning',
      statusLabel: o.status === 'shop_pending' ? 'مستني المحل' : waitingMoney ? 'حوّل للمحل' : 'بيتحضّر',
      totalLabel: 'التوصيل',
      total: o.minFee ?? 0,
      primary: tracking,
    };
  }
  if (o.status === 'new') {
    const offers = !shops;
    return {
      ...base,
      tab: 'now',
      detail: `${what} · ${offers ? (o.pendingOffers > 0 ? `وصلك ${ar(o.pendingOffers)} عروض` : 'مستني عروض المناديب') : 'بيدوّر على مندوب'}`,
      tone: 'warning',
      statusLabel: 'بيدوّر على مندوب',
      totalLabel: offers ? 'عرضك للتوصيل' : 'التوصيل',
      total: (offers ? o.customerFee : o.minFee) ?? 0,
      primary: offers ? { label: 'شوف العروض', kind: 'offers' } : tracking,
    };
  }
  return {
    ...base,
    tab: 'now',
    detail: [what, courier ? `${courier} · ${trackingSubtitle(o).replace('المندوب ', '')}` : ''].filter(Boolean).join(' · '),
    tone: 'primary',
    statusLabel: o.status === 'picked_up' || o.status === 'to_customer' ? 'جاي ليك' : 'في الطريق',
    totalLabel: 'التوصيل',
    total: o.deliveryFee ?? 0,
    primary: tracking,
    secondary: { label: 'شات', kind: 'chat' },
  };
}

/* ---------------------------------------------------------------- courier order history */

const COURIER_CANCELLED_BY: Record<string, string> = {
  customer: 'العميل لغاه',
  courier: 'إنت رجّعته',
  admin: 'الإدارة لغته',
  system: 'اتلغى أوتوماتيك',
  shop: 'المحل رفضه',
};

/**
 * How the courier's "سجل الأوردرات" shows one of his orders (GET /courier/orders/my). Done orders show what he
 * earned (fee − commission); active ones open the order screen; done ones its invoices.
 */
export function courierHistoryItem(o: CourierOrder): HistoryItem {
  const shops = o.type === 'shops';
  const title = shops ? `من المحلات · ${shopsWord(o.stops.length)}` : o.type === 'anywhere' ? 'من أي مكان' : 'أي حاجة';
  const what = shops ? o.stops.map((s) => s.shopName).join('، ') : o.description ?? '';
  const customer = o.customer?.name ? `العميل ${o.customer.name.split(' ')[0]}` : '';
  const base = {
    id: o.id,
    type: o.type,
    number: orderLabel(o.orderNumber, o.id),
    date: whenText(o.acceptedAt ?? o.createdAt),
    title,
    shopIds: o.stops.map((s) => s.shopId),
  };

  if (isEnded(o.status)) {
    const reason = o.cancelReason ? ` · السبب: ${o.cancelReason}` : '';
    return {
      ...base,
      tab: 'cancel',
      detail: [what, customer, `${COURIER_CANCELLED_BY[o.cancelledBy ?? 'system']}${reason}`].filter(Boolean).join(' · '),
      tone: 'danger',
      statusLabel: o.status === 'expired' ? 'انتهى' : 'ملغي',
      totalLabel: 'التوصيل',
      total: o.deliveryFee ?? 0,
    };
  }

  if (isDone(o.status)) {
    const fee = o.deliveryFee ?? 0;
    const commission = o.commissionAmount ?? 0;
    return {
      ...base,
      tab: 'past',
      date: whenText(o.deliveredAt ?? o.acceptedAt ?? o.createdAt),
      detail: [what, customer, `التوصيل ${money(fee)} − العمولة ${money(commission)}`].filter(Boolean).join(' · '),
      tone: 'success',
      statusLabel: 'اتسلّم',
      totalLabel: 'صافي ليك',
      total: Math.max(0, fee - commission),
      primary: { label: 'الفواتير', kind: 'invoice' },
    };
  }

  return {
    ...base,
    tab: 'now',
    detail: [what, customer].filter(Boolean).join(' · '),
    tone: 'primary',
    statusLabel: o.status === 'picked_up' || o.status === 'to_customer' ? 'رايح للعميل' : 'شغال عليه',
    totalLabel: 'التوصيل',
    total: o.deliveryFee ?? 0,
    primary: { label: 'افتح الأوردر', kind: 'open' },
  };
}

/* ---------------------------------------------------------------- rating */

/** 16-Delivered quick tags → backend codes. */
export const RATING_TAG_OPTIONS: { code: RatingTag; label: string }[] = [
  { code: 'FAST', label: 'سريع' },
  { code: 'RESPECTFUL', label: 'محترم' },
  { code: 'ITEMS_OK', label: 'الحاجة سليمة' },
  { code: 'QUICK_REPLY', label: 'ردّ عليا بسرعة' },
];

const PLACE_ORDINALS = ['الأول', 'التاني', 'التالت', 'الرابع', 'الخامس', 'السادس', 'السابع', 'التامن', 'التاسع', 'العاشر'];

/** "Order anything" place: "المكان التاني" when there are several places, else "المشتريات" (same names as the server's). */
export function placeName(placeNo: number | null | undefined, places: number): string {
  if (!placeNo || places <= 1) return 'المشتريات';
  return `المكان ${PLACE_ORDINALS[placeNo - 1] ?? `رقم ${ar(placeNo)}`}`;
}

/** Name of an invoice: the shop, or the place of an anything order. */
export const invoiceName = (inv: { shopName: string | null; placeNo?: number | null }, places: number) => inv.shopName ?? placeName(inv.placeNo, places);

/** Left-to-right isolate: keeps a number / address in its own LTR run inside Arabic (RTL) text. */
const LTR = (s: string) => `⁦${s}⁩`;

/**
 * Wallet number for display, always left-to-right with Latin digits: "01122334455" → "011 2233 4455"; an InstaPay
 * address stays as-is. (Arabic digits inside RTL text showed the groups in reverse order, and wallet apps expect
 * 0-9 when it is copied.)
 */
export function walletNumberText(n: string): string {
  return LTR(/^0\d{10}$/.test(n) ? formatLocalPhone(n, false) : n);
}


/* ---------------------------------------------------------------- dashboard shop ("shop-first") orders */

/** Minutes left until an instant, rounded up (0 when passed). */
export const minutesLeft = (iso: string | null | undefined, now = Date.now()) =>
  iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60_000)) : 0;

/** Timeline of a dashboard shop order: the shop prepares first, the courier moves when the food is almost ready. */
function shopTrackingSteps(o: CustomerOrder): { steps: { title: string; subtitle?: string }[]; current: number } {
  const s = o.shop!;
  // the restaurants still in the order (an order may hold two, or a restaurant + a normal shop)
  const active = o.stops.filter(stopActive);
  const restaurants = active.filter((st) => st.managed);
  const shopName = (restaurants.length ? restaurants : o.stops.slice(0, 1)).map((st) => st.shopName).join(' و') || 'المحل';
  const steps = [
    {
      title: o.status === 'shop_pending' ? `مستني ${shopName} يوافق` : `${shopName} بيحضّر طلبك`,
      subtitle: s.readyAt ? `جاهز حوالي ${timeText(s.readyAt)}` : s.shopAcceptedAt ? `وافق ${timeText(s.shopAcceptedAt)}` : undefined,
    },
    { title: 'مندوب قبل الأوردر', subtitle: o.acceptedAt ? timeText(o.acceptedAt) : 'بيظهر للمناديب قبل ما الأكل يجهز بشوية' },
    { title: active.length > 1 ? 'المندوب بيلف على المحلات' : 'المندوب رايح يستلم من المحل' },
    { title: 'في الطريق ليك', subtitle: o.pickedUpAt ? `استلم الأكل ${timeText(o.pickedUpAt)}` : undefined },
    { title: 'تم التسليم', subtitle: o.deliveredAt ? timeText(o.deliveredAt) : undefined },
  ];
  const current: Record<OrderStatus, number> = {
    shop_pending: 0,
    preparing: 0,
    new: 1,
    accepted: 2,
    to_shop: 2,
    buying: 2,
    picked_up: 3,
    to_customer: 3,
    delivered: 5,
    closed: 5,
    cancelled: 0,
    expired: 0,
  };
  return { steps, current: current[o.status] };
}
