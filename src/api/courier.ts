import type { PageResponse } from './catalog';
import { api } from './client';
import { appendImage, multipart } from './multipart';
import type { FinalInvoice, Invoice, OrderScope, OrderStatus, OrderStop, PaymentMethod } from './orders';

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
  type: 'shops' | 'anything';
  scope: OrderScope | null;
  description: string | null;
  stops: OrderStop[];
  closedWarning: boolean;
  pickupAddress: string | null;
  dropoffAddress: string;
  /** pickup → dropoff (anything) */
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
  myOffer: { id: number; price: number; status: string; expiresAt: string } | null;
  createdAt: string;
  expiresAt: string;
};

/** An order assigned to me: full customer info + address. */
export type CourierOrder = {
  id: number;
  orderNumber: string;
  type: 'shops' | 'anything';
  scope: OrderScope | null;
  status: OrderStatus;
  description: string | null;
  stops: OrderStop[];
  closedWarning: boolean;
  pickup: { lat: number; lng: number; address: string | null } | null;
  dropoff: {
    lat: number;
    lng: number;
    address: string;
    building: string | null;
    floor: string | null;
    apartment: string | null;
    landmark: string | null;
  };
  customer: { id: number; name: string; phone: string };
  distanceKm: number | null;
  deliveryFee: number;
  commissionRate: number;
  commissionAmount: number;
  paymentMethod: PaymentMethod;
  paidWith: PaymentMethod | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  createdAt: string;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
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
export async function sendOffer(orderId: number, price: number): Promise<FeedItem['myOffer']> {
  const { data } = await api.post<FeedItem['myOffer']>(`/api/v1/courier/orders/${orderId}/offers`, { price });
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
  body: { paymentMethod: PaymentMethod; paymentReceived: true; lat: number; lng: number },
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
  items: { name: string; price: number; isSubstitute?: boolean }[];
  photoUri: string;
  photoLat: number;
  photoLng: number;
  /** ISO-8601 */
  photoTakenAt: string;
  receiptPhotoUri?: string | null;
};

/** Multipart upload; the same stop again replaces its invoice. Too old → INVOICE_PHOTO_STALE, too far → INVOICE_TOO_FAR. */
export async function uploadInvoice(orderId: number, input: InvoiceInput): Promise<Invoice> {
  const form = new FormData();
  if (input.stopId != null) form.append('stopId', String(input.stopId));
  input.items.forEach((it, i) => {
    form.append(`items[${i}].name`, it.name);
    form.append(`items[${i}].price`, String(it.price));
    form.append(`items[${i}].isSubstitute`, String(!!it.isSubstitute));
  });
  form.append('photoLat', String(Math.round(input.photoLat * 1e7) / 1e7));
  form.append('photoLng', String(Math.round(input.photoLng * 1e7) / 1e7));
  form.append('photoTakenAt', input.photoTakenAt);
  await appendImage(form, 'photo', input.photoUri);
  if (input.receiptPhotoUri) await appendImage(form, 'receiptPhoto', input.receiptPhotoUri);
  const { data } = await api.post<Invoice>(`/api/v1/courier/orders/${orderId}/invoices`, form, { ...multipart(), timeout: 90_000 });
  return data;
}
