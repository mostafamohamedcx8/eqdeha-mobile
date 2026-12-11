import type { PageResponse } from './catalog';
import { api } from './client';
import { appendImage, multipart } from './multipart';
import type { FinalInvoice, Invoice, OrderScope, OrderStatus, OrderStop, PaymentMethod, ShopFlow, VoiceNote } from './orders';

/*
 * Courier endpoints (/api/v1/courier/**) — mirrors the backend CourierDtos / OrderDtos.
 * Money is EGP with 2 decimals (JSON number). Enum values are lower-case.
 */

export type DebtStatus = 'ok' | 'suspended_pending' | 'suspended';

/** GET /api/v1/courier/me (the parts the courier screens use). */
export type CourierMe = {
  id: number;
  name: string;
  phone: string;
  photoUrl: string | null;
  email?: string | null;
  /** "YYYY-MM-DD" */
  birthDate?: string | null;
  address?: string | null;
  plateNumber?: string | null;
  createdAt?: string | null;
  points: number;
  vehicleType: string | null;
  vehicleColor: string | null;
  walletType: 'vodafone_cash' | 'instapay' | null;
  walletNumber: string | null;
  approvalStatus: string;
  /** owed to the app (EGP) */
  debt: number;
  debtStatus: DebtStatus;
  online: boolean;
  ratingAvg: number;
  ratingCount: number;
  /** debt that stops new work (config `debt_limit`) */
  debtLimit: number;
};

/** Feed card, BEFORE accepting: street names, distance and money only. */
export type FeedItem = {
  id: number;
  orderNumber: string;
  type: 'shops' | 'anything' | 'anywhere';
  scope: OrderScope | null;
  description: string | null;
  /** anything / anywhere: the customer recorded the description; null = text only */
  voiceNote: VoiceNote | null;
  stops: OrderStop[];
  closedWarning: boolean;
  pickupAddress: string | null;
  /** "order anywhere" bought in a listed area: its name (null for a map point / other types) */
  areaName?: string | null;
  dropoffAddress: string;
  /** false = text-only delivery address: no map point, no distance to the customer */
  dropoffHasLocation: boolean;
  /** shops orders outside the service area: road km outside (the fee is then negotiable); null inside */
  outsideKm: number | null;
  /** anything orders: how many places to buy from */
  placesCount: number | null;
  /** "from anywhere": whole road km pickup → dropoff the price range is made of (fixed when the order was placed) */
  distanceKm: number | null;
  /** straight line from my last location to the first shop / pickup; null when unknown */
  distanceFromMeKm: number | null;
  priceType: 'fixed' | 'negotiable';
  /** shops: the fixed fee; anything: the customer's fee */
  fee: number;
  minFee: number | null;
  maxFee: number | null;
  paymentMethod: PaymentMethod;
  commissionRate: number;
  myCommission: number;
  /** fee − myCommission: what I keep */
  myEarnings: number;
  /** my pending offer; placesCount = I said the order needs this many places ("order anything") */
  myOffer: { id: number; price: number; placesCount?: number | null; status: string; expiresAt: string } | null;
  /** "order anything": prices for the places stepper (fee = base + extraPlaceFee × (n − 1) + outside) */
  placesPricing?: { baseFee: number; extraPlaceFee: number; outsideKmFee: number; maxPlaces: number } | null;
  /** anything / anywhere: where to buy, the FULL text the customer typed (+ the map point for "from anywhere") */
  pickup?: CourierOrder['pickup'];
  /** the FULL delivery address as the customer entered it (street, building, floor, apartment, landmark) */
  dropoff?: CourierOrder['dropoff'];
  /** EGP between two prices on my offer stepper (server config fee_step) */
  feeStep?: number;
  /** dashboard shop order: the food is being prepared, readyAt = when it's ready */
  shop?: ShopFlow | null;
  createdAt: string;
  expiresAt: string;
};

/** An order assigned to me: full customer info + address. */
export type CourierOrder = {
  id: number;
  orderNumber: string;
  type: 'shops' | 'anything' | 'anywhere';
  scope: OrderScope | null;
  status: OrderStatus;
  description: string | null;
  /** anything / anywhere: the customer recorded the description; null = text only */
  voiceNote: VoiceNote | null;
  stops: OrderStop[];
  closedWarning: boolean;
  /** anything orders: where to buy — text only (lat/lng null): no map button */
  /** where the courier buys. "order anywhere": a listed area (areaId + areaName) or a map point (lat/lng); address = the detailed text */
  pickup: { lat: number | null; lng: number | null; address: string | null; areaId?: string | null; areaName?: string | null } | null;
  dropoff: {
    /** null = text-only address: find it from the text + chat */
    lat: number | null;
    lng: number | null;
    address: string;
    building: string | null;
    floor: string | null;
    apartment: string | null;
    landmark: string | null;
  };
  /** phone only while the order is in progress (accepted … to_customer) */
  customer: { id: number; name: string; phone: string | null };
  distanceKm: number | null;
  deliveryFee: number;
  commissionRate: number;
  commissionAmount: number;
  paymentMethod: PaymentMethod;
  paidWith: PaymentMethod | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  /** transfer orders: the customer's payment screenshot — required before I can deliver */
  paymentProofUrl: string | null;
  paymentReportedAt: string | null;
  /** the customer chose "هدفع كاش عند الاستلام" */
  cashConfirmedAt?: string | null;
  /** the customer confirmed "استلمت الأوردر" (status closed) */
  receivedAt: string | null;
  priceType: 'fixed' | 'negotiable';
  minFee: number | null;
  maxFee: number | null;
  outsideKm: number | null;
  /** anything orders: how many places to buy from */
  placesCount: number | null;
  createdAt: string;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  /** dashboard shop order: the shop made the invoice (no upload), itemsPaidToShop → collect the fee only */
  shop?: ShopFlow | null;
};

export type DeliveryResult = {
  order: CourierOrder;
  pointsEarned: number;
  commissionAmount: number;
  debt: number;
  debtStatus: DebtStatus;
};

/* ---------------------------------------------------------------- me / availability */

export async function getCourierMe(): Promise<CourierMe> {
  const { data } = await api.get<CourierMe>('/api/v1/courier/me');
  return data;
}

export async function setAvailability(online: boolean): Promise<{ online: boolean; onlineAt: string | null }> {
  const { data } = await api.patch<{ online: boolean; onlineAt: string | null }>('/api/v1/courier/availability', { online });
  return data;
}

/* ---------------------------------------------------------------- feed */

/** NEW orders near me (offline → 403 COURIER_OFFLINE, debt limit → COURIER_DEBT_LIMIT). */
export async function getFeed(page = 0, size = 30): Promise<PageResponse<FeedItem>> {
  const { data } = await api.get<PageResponse<FeedItem>>('/api/v1/courier/orders/available', { params: { page, size } });
  return data;
}

/** Take it at the listed fee (first wins → ORDER_TAKEN). Busy before pickup → COURIER_BUSY. */
export async function acceptOrder(orderId: number): Promise<CourierOrder> {
  const { data } = await api.post<CourierOrder>(`/api/v1/courier/orders/${orderId}/accept`);
  return data;
}

/** "Not for me": hides the order from my feed. */
export async function dismissOrder(orderId: number): Promise<void> {
  await api.post(`/api/v1/courier/orders/${orderId}/reject`);
}

/** Anything orders: my own price, inside the order's min..max. */
/**
 * An offer on a NEW order: a price (negotiable orders), and / or — "order anything" — `placesCount` = "this needs N
 * places" (inside the area the server sets the formula's price; outside `price` within N's range). The customer
 * accepts or rejects; after acceptance the count never changes.
 */
export async function sendOffer(orderId: number, price?: number, placesCount?: number): Promise<FeedItem['myOffer']> {
  const { data } = await api.post<FeedItem['myOffer']>(`/api/v1/courier/orders/${orderId}/offers`, { price, placesCount });
  return data;
}

export async function withdrawOffer(orderId: number): Promise<void> {
  await api.delete(`/api/v1/courier/orders/${orderId}/offers`);
}

/* ---------------------------------------------------------------- my orders */

export async function getMyCourierOrders(query: { status?: OrderStatus; page?: number; size?: number }): Promise<PageResponse<CourierOrder>> {
  const { data } = await api.get<PageResponse<CourierOrder>>('/api/v1/courier/orders/my', { params: query });
  return data;
}

export async function getCourierOrder(orderId: number): Promise<CourierOrder> {
  const { data } = await api.get<CourierOrder>(`/api/v1/courier/orders/${orderId}`);
  return data;
}

/** Invoices of my order (same endpoint as the customer's). */
export async function getOrderInvoices(orderId: number): Promise<Invoice[]> {
  const { data } = await api.get<Invoice[]>(`/api/v1/orders/${orderId}/invoices`);
  return data;
}

export async function getOrderFinalInvoice(orderId: number): Promise<FinalInvoice> {
  const { data } = await api.get<FinalInvoice>(`/api/v1/orders/${orderId}/final-invoice`);
  return data;
}

/* ---------------------------------------------------------------- journey */

const post = async (path: string, body?: unknown) => (await api.post<CourierOrder>(path, body)).data;

/** accepted → to_shop */
export const startOrder = (id: number) => post(`/api/v1/courier/orders/${id}/start`);
/** shops: at this shop (stop → arrived, order → buying) */
export const arriveAtStop = (id: number, stopId: number) => post(`/api/v1/courier/orders/${id}/stops/${stopId}/arrive`);
/** anything: at the pickup (→ buying) */
export const arriveAtPickup = (id: number) => post(`/api/v1/courier/orders/${id}/arrive`);
/** buying → picked_up (every stop invoiced, else INVOICES_MISSING) */
export const pickupOrder = (id: number, at?: { lat: number; lng: number } | null) => post(`/api/v1/courier/orders/${id}/pickup`, at ?? {});
/** picked_up → to_customer */
export const headToCustomer = (id: number) => post(`/api/v1/courier/orders/${id}/to-customer`);

export async function deliverOrder(
  id: number,
  /** lat/lng: my position if the phone knows it (info only, never required) */
  body: { paymentMethod: PaymentMethod; paymentReceived: true; lat?: number; lng?: number },
): Promise<DeliveryResult> {
  const { data } = await api.post<DeliveryResult>(`/api/v1/courier/orders/${id}/deliver`, body);
  return data;
}

/** Give the order back (before pickup only); it returns to the other couriers. */
export async function giveBackOrder(id: number, reason: string): Promise<void> {
  await api.post(`/api/v1/courier/orders/${id}/cancel`, { reason });
}

export type InvoiceInput = {
  /** shops orders; omit for anything */
  stopId?: number;
  /** anything orders: which place (1..placesCount) */
  placeNo?: number;
  /** 0..50 items; none = a 0 EGP invoice */
  items: { name: string; price: number; isSubstitute?: boolean }[];
  /** optional */
  photoUri?: string | null;
  /** where / when the photo was taken: optional info for support, never checked by the server */
  photoLat?: number | null;
  photoLng?: number | null;
  /** ISO-8601 */
  photoTakenAt?: string | null;
  receiptPhotoUri?: string | null;
};

/** Multipart upload; the same stop / place again replaces its invoice. Photo and items optional (0 EGP is fine). */
export async function uploadInvoice(orderId: number, input: InvoiceInput): Promise<Invoice> {
  const form = new FormData();
  if (input.stopId != null) form.append('stopId', String(input.stopId));
  if (input.placeNo != null) form.append('placeNo', String(input.placeNo));
  input.items.forEach((it, i) => {
    form.append(`items[${i}].name`, it.name);
    form.append(`items[${i}].price`, String(it.price));
    form.append(`items[${i}].isSubstitute`, String(!!it.isSubstitute));
  });
  if (input.photoLat != null && input.photoLng != null) {
    form.append('photoLat', String(Math.round(input.photoLat * 1e7) / 1e7));
    form.append('photoLng', String(Math.round(input.photoLng * 1e7) / 1e7));
  }
  if (input.photoTakenAt) form.append('photoTakenAt', input.photoTakenAt);
  if (input.photoUri) await appendImage(form, 'photo', input.photoUri);
  if (input.receiptPhotoUri) await appendImage(form, 'receiptPhoto', input.receiptPhotoUri);
  const { data } = await api.post<Invoice>(`/api/v1/courier/orders/${orderId}/invoices`, form, { ...multipart(), timeout: 90_000 });
  return data;
}

/* ---------------------------------------------------------------- balance (wallet screen) */

export type LedgerType = 'commission' | 'payment' | 'advance' | 'advance_closed' | 'points_redeem' | 'points_discount';

export type LedgerItem = {
  id: number;
  type: LedgerType;
  /** signed: − owed to the app (commission), + credited by the app */
  amount: number;
  orderId: number | null;
  createdAt: string;
};

/** My account with the app: balance = −debt (negative = I owe; at minBalance = −debt_limit no new orders). */
export type Balance = { balance: number; minBalance: number; history: PageResponse<LedgerItem> };

export async function getBalance(page = 0, size = 20): Promise<Balance> {
  const { data } = await api.get<Balance>('/api/v1/courier/balance', { params: { page, size } });
  return data;
}


// ------------------------------------------------------------------ paying the commission

/** GET /api/v1/courier/commission-payments/pay-to: the app's accounts (null = not set by the admin yet). */
export type PayTo = { vodafoneCash: string | null; instapay: string | null };

export type CommissionMethod = 'vodafone_cash' | 'instapay' | 'cash' | 'other';
export type CommissionPaymentStatus = 'pending' | 'confirmed' | 'rejected';

export type CommissionPayment = {
  id: number;
  amount: number;
  method: CommissionMethod;
  proofUrl: string | null;
  status: CommissionPaymentStatus;
  /** credited at upload while the admin reviews (null = none) */
  advanceAmount: number | null;
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
};

export async function getPayTo(): Promise<PayTo> {
  const { data } = await api.get<PayTo>('/api/v1/courier/commission-payments/pay-to');
  return data;
}

/** My payments, newest first. */
export async function listCommissionPayments(page = 0, size = 5): Promise<PageResponse<CommissionPayment>> {
  const { data } = await api.get<PageResponse<CommissionPayment>>('/api/v1/courier/commission-payments', { params: { page, size } });
  return data;
}

/** I transferred the commission: amount + method + the transfer screenshot (required). One pending at a time. */
export async function submitCommissionPayment(amount: number, method: CommissionMethod, photoUri: string): Promise<CommissionPayment> {
  const form = new FormData();
  form.append('amount', amount.toFixed(2));
  form.append('method', method);
  await appendImage(form, 'photo', photoUri);
  const { data } = await api.post<CommissionPayment>('/api/v1/courier/commission-payments', form, multipart());
  return data;
}

// ------------------------------------------------------------------ earnings ("أرباحي")

export type EarningsPeriod = 'today' | 'week' | 'month' | 'year';

export interface EarningsBucket {
  /** yyyy-MM-dd (a day: week / month) or yyyy-MM (a month: year) */
  key: string;
  ordersCount: number;
  earnings: number;
}

export interface EarningOrder {
  id: number;
  orderNumber: string;
  type: string;
  deliveredAt: string;
  deliveryFee: number;
  commissionAmount: number;
  earnings: number;
}

export interface EarningsResponse {
  period: EarningsPeriod;
  from: string;
  to: string;
  ordersCount: number;
  totalFees: number;
  totalCommission: number;
  /** totalFees − totalCommission = what I keep */
  earnings: number;
  /** week / month: one per day, year: one per month (oldest first); today: none */
  buckets: EarningsBucket[];
  /** newest first, at most 100 */
  orders: EarningOrder[];
}

/** GET /api/v1/courier/earnings?period= — delivery fee − commission of my delivered orders (Cairo calendar). */
export async function getEarnings(period: EarningsPeriod): Promise<EarningsResponse> {
  const { data } = await api.get<EarningsResponse>('/api/v1/courier/earnings', { params: { period } });
  return data;
}
