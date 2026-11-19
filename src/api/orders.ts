import type { PageResponse } from './catalog';
import { api } from './client';

/*
 * Customer order endpoints (/api/v1/orders/**) — mirrors the backend OrderDtos / InvoiceDtos / RatingDtos.
 * Money is EGP with 2 decimals (JSON number: 15 = 15 EGP, 1.5 = 1 EGP 50 piasters).
 * Enum values are lower-case strings.
 */

export type OrderType = 'shops' | 'anything';
export type OrderScope = 'inside' | 'outside';
export type PaymentMethod = 'cash' | 'transfer';
export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'to_shop'
  | 'buying'
  | 'picked_up'
  | 'to_customer'
  | 'delivered'
  | 'closed'
  | 'cancelled'
  | 'expired';
export type WalletType = 'vodafone_cash' | 'instapay';

export type LatLngBody = { lat: number; lng: number };

/** The backend stores coordinates as DECIMAL(10,7). */
const r7 = (v: number) => Math.round(v * 1e7) / 1e7;
const point = <T extends LatLngBody>(p: T): T => ({ ...p, lat: r7(p.lat), lng: r7(p.lng) });

/** Delivery address, copied onto the order. `address` = street / area text. */
export type DropoffBody = LatLngBody & {
  address: string;
  building?: string;
  floor?: string;
  apartment?: string;
  landmark?: string;
};

export type PickupBody = LatLngBody & { address?: string };

export type OrderStop = {
  id: number;
  seq: number;
  shopId: number;
  shopName: string;
  shopStreet: string;
  shopLat: number | null;
  shopLng: number | null;
  requestText: string;
  /** shop was outside its hours / switched off when ordered (info only) */
  closedWarning: boolean;
  status: 'pending' | 'arrived' | 'purchased';
};

/** Courier of the customer's own order. Wallet only while the order is in progress. */
export type AssignedCourier = {
  id: number;
  name: string;
  photoUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  vehicleType: string | null;
  vehicleColor: string | null;
  plateNumber: string | null;
  walletType: WalletType | null;
  walletNumber: string | null;
};

/** Courier shown on an offer (no wallet). */
export type CourierPublic = Omit<AssignedCourier, 'walletType' | 'walletNumber'>;

export type CustomerOrder = {
  id: number;
  /** "EQ-000042" */
  orderNumber: string;
  type: OrderType;
  scope: OrderScope | null;
  status: OrderStatus;
  description: string | null;
  stops: OrderStop[];
  closedWarning: boolean;
  pickup: (PickupBody & { address: string | null }) | null;
  dropoff: {
    lat: number;
    lng: number;
    address: string;
    building: string | null;
    floor: string | null;
    apartment: string | null;
    landmark: string | null;
  };
  priceType: 'fixed' | 'negotiable';
  distanceKm: number | null;
  distanceSource: 'GOOGLE' | 'ESTIMATED' | null;
  minFee: number | null;
  maxFee: number | null;
  /** anything orders: the customer's offered fee */
  customerFee: number | null;
  /** set when a courier accepts */
  deliveryFee: number | null;
  paymentMethod: PaymentMethod;
  courier: AssignedCourier | null;
  pendingOffers: number;
  cancelledBy: 'customer' | 'courier' | 'admin' | 'system' | null;
  cancelReason: string | null;
  paidWith: PaymentMethod | null;
  createdAt: string;
  acceptedAt: string | null;
  expiresAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  ratedAt: string | null;
  cancelledAt: string | null;
};

export type Offer = {
  id: number;
  price: number;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';
  createdAt: string;
  expiresAt: string;
  courier: CourierPublic;
};

export type InvoiceItem = { name: string; price: number; isSubstitute: boolean };

export type Invoice = {
  id: number;
  /** null for anything orders (one invoice for the whole order) */
  stopId: number | null;
  shopName: string | null;
  items: InvoiceItem[];
  total: number;
  /** relative paths — use fileUrl() */
  photoUrl: string;
  receiptPhotoUrl: string | null;
  photoLat: number;
  photoLng: number;
  photoTakenAt: string;
  status: 'active' | 'replaced' | 'void';
  createdAt: string;
};

export type FinalInvoice = {
  orderId: number;
  orderNumber: string;
  status: OrderStatus;
  invoices: { invoiceId: number; stopId: number | null; shopName: string | null; total: number }[];
  itemsTotal: number;
  deliveryFee: number;
  /** the customer's points voucher, off the delivery fee only (capped at it); 0 when none */
  pointsDiscount: number;
  /** what the courier collects = items + fee − pointsDiscount */
  total: number;
  paymentMethod: PaymentMethod;
  /** every stop has an invoice */
  complete: boolean;
};

export type ShopsQuote = {
  type: 'shops';
  priceType: 'fixed';
  deliveryFee: number;
  minFee: number;
  maxFee: number;
  distanceKm: number | null;
  distanceSource: string | null;
  shopCount: number;
};

export type AnythingQuote = { distanceKm: number; distanceSource: string; minFee: number; maxFee: number };

export type RatingTag = 'FAST' | 'RESPECTFUL' | 'ITEMS_OK' | 'QUICK_REPLY';

export type RatingResult = {
  id: number;
  orderId: number;
  stars: number;
  tags: { code: RatingTag; label: string }[];
  comment: string | null;
  createdAt: string;
  /** points the customer got for rating */
  pointsEarned: number;
};

/* ---------------------------------------------------------------- pricing */

/** Fixed fee of a shops order (base + extra per shop). Unknown shop → 404, too many → TOO_MANY_SHOPS. */
export async function quoteShops(shopIds: number[], dropoff: LatLngBody): Promise<ShopsQuote> {
  const { data } = await api.post<ShopsQuote>('/api/v1/orders/quote', {
    type: 'shops',
    shopIds,
    dropoffLat: r7(dropoff.lat),
    dropoffLng: r7(dropoff.lng),
  });
  return data;
}

/** Allowed fee range of an anything order (by the pickup → dropoff distance). */
export async function quoteAnything(pickup: LatLngBody, dropoff: LatLngBody): Promise<AnythingQuote> {
  const { data } = await api.get<AnythingQuote>('/api/v1/orders/anything/quote', {
    params: { pickupLat: r7(pickup.lat), pickupLng: r7(pickup.lng), dropoffLat: r7(dropoff.lat), dropoffLng: r7(dropoff.lng) },
  });
  return data;
}

/* ---------------------------------------------------------------- create / change */

export async function createShopsOrder(body: {
  stops: { shopId: number; requestText: string }[];
  dropoff: DropoffBody;
  paymentMethod: PaymentMethod;
}): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>('/api/v1/orders/shops', { ...body, dropoff: point(body.dropoff) });
  return data;
}

export async function createAnythingOrder(body: {
  scope: OrderScope;
  description: string;
  pickup: PickupBody;
  dropoff: DropoffBody;
  customerFee: number;
  paymentMethod: PaymentMethod;
}): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>('/api/v1/orders/anything', {
    ...body,
    pickup: point(body.pickup),
    dropoff: point(body.dropoff),
  });
  return data;
}

/** Anything order, while `new`, inside min..max (FEE_OUT_OF_RANGE). */
export async function changeFee(orderId: number, customerFee: number): Promise<CustomerOrder> {
  const { data } = await api.patch<CustomerOrder>(`/api/v1/orders/${orderId}/fee`, { customerFee });
  return data;
}

export async function cancelOrder(orderId: number, reason?: string): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>(`/api/v1/orders/${orderId}/cancel`, { reason: reason || undefined });
  return data;
}

/* ---------------------------------------------------------------- offers */

/** Open offers, cheapest first. */
export async function getOffers(orderId: number): Promise<Offer[]> {
  const { data } = await api.get<Offer[]>(`/api/v1/orders/${orderId}/offers`);
  return data;
}

export async function acceptOffer(orderId: number, offerId: number): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>(`/api/v1/orders/${orderId}/offers/${offerId}/accept`);
  return data;
}

export async function rejectOffer(orderId: number, offerId: number): Promise<void> {
  await api.post(`/api/v1/orders/${orderId}/offers/${offerId}/reject`);
}

/* ---------------------------------------------------------------- read */

export async function getOrder(orderId: number): Promise<CustomerOrder> {
  const { data } = await api.get<CustomerOrder>(`/api/v1/orders/${orderId}`);
  return data;
}

/** My orders, newest first. `unrated` = delivered, not rated, still inside the rating window. */
export async function getMyOrders(query: {
  status?: OrderStatus;
  unrated?: boolean;
  page?: number;
  size?: number;
}): Promise<PageResponse<CustomerOrder>> {
  const { data } = await api.get<PageResponse<CustomerOrder>>('/api/v1/orders/my', { params: query });
  return data;
}

/** Active invoices of the order (one per shop stop; one for an anything order). */
export async function getInvoices(orderId: number): Promise<Invoice[]> {
  const { data } = await api.get<Invoice[]>(`/api/v1/orders/${orderId}/invoices`);
  return data;
}

export async function getFinalInvoice(orderId: number): Promise<FinalInvoice> {
  const { data } = await api.get<FinalInvoice>(`/api/v1/orders/${orderId}/final-invoice`);
  return data;
}

/* ---------------------------------------------------------------- rating */

export async function rateOrder(
  orderId: number,
  body: { stars: number; tags: RatingTag[]; comment?: string },
): Promise<RatingResult> {
  const { data } = await api.post<RatingResult>(`/api/v1/orders/${orderId}/rating`, {
    ...body,
    comment: body.comment?.trim() || undefined,
  });
  return data;
}
