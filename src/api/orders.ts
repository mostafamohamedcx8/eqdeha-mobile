import type { PageResponse } from './catalog';
import { api } from './client';
import { appendAudio, appendImage, multipart } from './multipart';

/*
 * Customer order endpoints (/api/v1/orders/**) — mirrors the backend OrderDtos / InvoiceDtos / RatingDtos.
 * Money is EGP with 2 decimals (JSON number: 15 = 15 EGP, 1.5 = 1 EGP 50 piasters).
 * Enum values are lower-case strings.
 */

/** anywhere = "اطلب أي حاجة من أي مكان": one buying place (listed area or map point), one invoice, price range */
export type OrderType = 'shops' | 'anything' | 'anywhere';
export type OrderScope = 'inside' | 'outside';
export type PaymentMethod = 'cash' | 'transfer';
export type OrderStatus =
  | 'shop_pending' // dashboard shop: waiting for the shop to accept
  | 'preparing' // dashboard shop: accepted, being made (couriers see it ~10 min before ready)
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
/** A map point rounded the same way; none for a text-only delivery address. */
const maybePoint = <T extends { lat?: number | null; lng?: number | null }>(p: T): T =>
  p.lat != null && p.lng != null ? { ...p, lat: r7(p.lat), lng: r7(p.lng) } : { ...p, lat: undefined, lng: undefined };

/**
 * Delivery address, copied onto the order. `address` = street / area text.
 * address + building + floor are required. lat/lng = the map point: both or neither (shops orders may be
 * text-only; anything orders need it).
 */
export type DropoffBody = {
  lat?: number | null;
  lng?: number | null;
  address: string;
  building: string;
  floor: string;
  apartment?: string;
  landmark?: string;
};


export type OrderStop = {
  id: number;
  seq: number;
  shopId: number;
  shopName: string;
  shopStreet: string;
  shopLat: number | null;
  shopLng: number | null;
  /** "" when the customer only recorded the request */
  requestText: string;
  /** the customer recorded this request (play it); null = text only */
  voiceNote: VoiceNote | null;
  /** shop was outside its hours / switched off when ordered (info only) */
  closedWarning: boolean;
  status: 'pending' | 'arrived' | 'purchased';
  /** products the customer picked from a dashboard shop (empty / missing for free-text stops) */
  items?: StopItem[];
  /** a restaurant (dashboard shop): it accepts, prepares and writes this stop's invoice */
  managed?: boolean;
  /** the restaurant's answer; null / missing for a normal shop. rejected / timed_out / dropped = left the order */
  shopStatus?: StopShopStatus | null;
  /** this restaurant's timer, payment and wallets (null for a normal shop) */
  shop?: ShopFlow | null;
};

export type StopShopStatus = 'pending' | 'accepted' | 'rejected' | 'timed_out' | 'dropped';

/** The stop is still part of the order (a normal shop, or a restaurant that accepted / hasn't answered yet). */
export function stopActive(s: OrderStop): boolean {
  return !s.managed || !s.shopStatus || s.shopStatus === 'pending' || s.shopStatus === 'accepted';
}

/** Courier of the customer's own order. Wallet and phone only while the order is in progress (accepted … to_customer). */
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
  /** +201XXXXXXXXX — for the chat's call button (normal phone call, outside the app) */
  phone: string | null;
};

/** Courier shown on an offer (no wallet, no phone). */
export type CourierPublic = Omit<AssignedCourier, 'walletType' | 'walletNumber' | 'phone'>;

export type CustomerOrder = {
  id: number;
  /** "EQ-000042" */
  orderNumber: string;
  type: OrderType;
  scope: OrderScope | null;
  status: OrderStatus;
  description: string | null;
  /** anything / anywhere: recording of the description; null = text only */
  voiceNote: VoiceNote | null;
  stops: OrderStop[];
  closedWarning: boolean;
  /** anything orders: where to buy — free text (lat/lng null for new orders); shops: null */
  /** where the courier buys. "order anywhere": a listed area (areaId + areaName) or a map point (lat/lng); address = the detailed text */
  pickup: { lat: number | null; lng: number | null; address: string | null; areaId?: string | null; areaName?: string | null } | null;
  dropoff: {
    /** null = text-only address (shops orders) */
    lat: number | null;
    lng: number | null;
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
  cancelledBy: 'customer' | 'courier' | 'admin' | 'system' | 'shop' | null;
  cancelReason: string | null;
  paidWith: PaymentMethod | null;
  /** transfer orders: the customer's payment screenshot (URL) and when they tapped "دفعت" */
  paymentProofUrl: string | null;
  paymentReportedAt: string | null;
  /** "هدفع كاش عند الاستلام" chosen on the final invoice (null = not chosen / switched to a transfer) */
  cashConfirmedAt?: string | null;
  createdAt: string;
  acceptedAt: string | null;
  expiresAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  /** the customer confirmed "استلمت الأوردر" (status → closed) */
  receivedAt: string | null;
  ratedAt: string | null;
  cancelledAt: string | null;
  /** shops / anything orders outside the service area: FULL road km outside (negotiable fee); null inside */
  outsideKm: number | null;
  /** anything orders: how many places the courier buys from (fee 15 + 5 per extra place) */
  placesCount: number | null;
  /** EGP between two prices on the fee stepper (server config fee_step) */
  feeStep?: number;
  /** dashboard shop orders only ("shop-first"): the shop's side; missing / null for normal orders */
  shop?: ShopFlow | null;
};

export type Offer = {
  id: number;
  price: number;
  /** "order anything": the courier says the order needs this many places (null = the order's own count) */
  placesCount?: number | null;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';
  createdAt: string;
  expiresAt: string;
  courier: CourierPublic;
};

export type InvoiceItem = { name: string; price: number; isSubstitute: boolean };

export type Invoice = {
  id: number;
  /** null for anything orders (they have one invoice per place, see placeNo) */
  stopId: number | null;
  /** anything orders: which place, 1..placesCount (null for shops orders) */
  placeNo?: number | null;
  /** place in the order: 1 = first invoice uploaded, 2 = second… (a re-upload keeps the number) */
  number: number;
  /** the invoice this one replaced (same stop), null for a first upload */
  replacesId: number | null;
  shopName: string | null;
  items: InvoiceItem[];
  total: number;
  /** relative paths — use fileUrl() */
  /** optional: an invoice may come without a photo */
  photoUrl: string | null;
  receiptPhotoUrl: string | null;
  /** where / when the photo was taken — optional info (null when the phone didn't know) */
  photoLat: number | null;
  photoLng: number | null;
  photoTakenAt: string | null;
  status: 'active' | 'replaced' | 'void';
  createdAt: string;
};

export type FinalInvoice = {
  orderId: number;
  orderNumber: string;
  status: OrderStatus;
  /** paidToShop: a restaurant paid by transfer — the courier doesn't collect it */
  invoices: { invoiceId: number; stopId: number | null; placeNo?: number | null; shopName: string | null; total: number; paidToShop?: boolean }[];
  itemsTotal: number;
  deliveryFee: number;
  /** the customer's points voucher, off the delivery fee only (capped at it); 0 when none */
  pointsDiscount: number;
  /** what the courier collects = items + fee − pointsDiscount */
  total: number;
  paymentMethod: PaymentMethod;
  /** every shop of the order was a restaurant paid by transfer: total = fee − discount only */
  itemsPaidToShop?: boolean;
  /** every stop has an invoice */
  complete: boolean;
};

export type ShopsQuote = {
  type: OrderType;
  /** fixed = inside the service area (or no map point); negotiable = outside: propose within minFee..maxFee */
  priceType: 'fixed' | 'negotiable';
  deliveryFee: number;
  minFee: number;
  maxFee: number;
  /** "from anywhere": whole road km pickup → dropoff (rounded up, ≥ 1) the range is made of */
  distanceKm: number | null;
  /** GOOGLE | ESTIMATED (Google failed: straight line × road factor); null = nothing measured */
  distanceSource: string | null;
  shopCount: number;
  /** first shop's fee; deliveryFee = baseFee + extraShopFee × extraShops */
  baseFee: number;
  extraShopFee: number;
  extraShops: number;
  /** FULL road km between the service-area boundary and the dropoff (0 = inside / no point / under 1 km) */
  outsideKm: number;
  /** EGP per full km outside */
  outsideKmFee: number;
  /** outsideKm × outsideKmFee (maxFee = minFee + outsideFee) */
  outsideFee: number;
  /** "from anywhere": EGP per km at the minimum / maximum (minFee = distanceKm × minKmFee) */
  minKmFee?: number | null;
  maxKmFee?: number | null;
  /** EGP between two prices on the proposal stepper (server config fee_step) */
  feeStep?: number;
};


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

/**
 * Shops order price: base (first shop + extra per shop); with a dropoff point outside the service area also the
 * km outside and the negotiable range. Unknown shop → 404, too many → TOO_MANY_SHOPS, too far → DROPOFF_TOO_FAR.
 */
export async function quoteShops(shopIds: number[], dropoff?: LatLngBody | null): Promise<ShopsQuote> {
  const { data } = await api.post<ShopsQuote>('/api/v1/orders/quote', {
    type: 'shops',
    shopIds,
    ...(dropoff ? { dropoffLat: r7(dropoff.lat), dropoffLng: r7(dropoff.lng) } : {}),
  });
  return data;
}

/** "Order anything" price for this many places (+ the map point if any): same rules and fields as shops. */
export async function quoteAnything(placesCount: number, dropoff?: LatLngBody | null): Promise<ShopsQuote> {
  const { data } = await api.post<ShopsQuote>('/api/v1/orders/quote', {
    type: 'anything',
    placesCount,
    ...(dropoff ? { dropoffLat: r7(dropoff.lat), dropoffLng: r7(dropoff.lng) } : {}),
  });
  return data;
}

/* ---------------------------------------------------------------- create / change */

/** A recording on an order request: public URL (via `fileUrl`) + length. `id` only right after the upload. */
export type VoiceNote = { id: number | null; url: string; durationSec: number };

/** Uploads a recording BEFORE the order is sent; the create request then sends its `id` as `voiceNoteId`. */
export async function uploadVoiceNote(uri: string, durationSec: number): Promise<VoiceNote> {
  const form = new FormData();
  await appendAudio(form, 'audio', uri);
  form.append('durationSec', String(Math.max(1, Math.round(durationSec))));
  const { data } = await api.post<VoiceNote>('/api/v1/orders/voice-notes', form, { ...multipart(), timeout: 60_000 });
  return data;
}

export async function createShopsOrder(body: {
  /** restaurant (dashboard shop): `items` = picked products (then text / voice are optional); + ONE other shop at most */
  stops: { shopId: number; requestText: string; voiceNoteId?: number; items?: { productId: number; quantity: number }[] }[];
  dropoff: DropoffBody;
  paymentMethod: PaymentMethod;
  /** outside the service area only: my proposed delivery fee (minFee..maxFee); ignored inside */
  customerFee?: number;
}): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>('/api/v1/orders/shops', { ...body, dropoff: maybePoint(body.dropoff) });
  return data;
}

/**
 * "Order anything": what, from how many places, the pickup as text, and the dropoff like shop orders.
 * `customerFee` only outside the area (my proposal inside the range); ignored inside.
 */
export async function createAnythingOrder(body: {
  scope?: OrderScope;
  description: string;
  voiceNoteId?: number;
  placesCount: number;
  pickupAddress: string;
  dropoff: DropoffBody;
  customerFee?: number;
  paymentMethod: PaymentMethod;
}): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>('/api/v1/orders/anything', { ...body, dropoff: maybePoint(body.dropoff) });
  return data;
}

/**
 * "Order from anywhere": `pickup` = where the courier BUYS — a map point + the detailed address text — and the
 * dropoff, which MUST have its map point too. The server prices the road km between them. No places count.
 */
export async function createAnywhereOrder(body: {
  description: string;
  voiceNoteId?: number;
  pickup: { lat: number; lng: number; details?: string };
  dropoff: DropoffBody;
  customerFee?: number;
  paymentMethod: PaymentMethod;
}): Promise<CustomerOrder> {
  const pickup = { ...body.pickup, lat: r7(body.pickup.lat), lng: r7(body.pickup.lng) };
  const { data } = await api.post<CustomerOrder>('/api/v1/orders/anywhere', { ...body, pickup, dropoff: maybePoint(body.dropoff) });
  return data;
}

/** "Order from anywhere" price range: Google road km pickup → dropoff (rounded up, ≥ 1 km) × the per-km fees. */
export async function quoteAnywhere(pickup: LatLngBody, dropoff: LatLngBody): Promise<ShopsQuote> {
  const { data } = await api.post<ShopsQuote>('/api/v1/orders/quote', {
    type: 'anywhere',
    pickupLat: r7(pickup.lat),
    pickupLng: r7(pickup.lng),
    dropoffLat: r7(dropoff.lat),
    dropoffLng: r7(dropoff.lng),
  });
  return data;
}

/** Anything order, while `new`, inside min..max (FEE_OUT_OF_RANGE). */
export async function changeFee(orderId: number, customerFee: number): Promise<CustomerOrder> {
  const { data } = await api.patch<CustomerOrder>(`/api/v1/orders/${orderId}/fee`, { customerFee });
  return data;
}

/**
 * Transfer orders: "دفعت" — the payment screenshot, while a courier works on the order (sending again replaces it).
 * Optional: the courier can deliver a transfer order once the money reached their wallet, with or without it.
 */
/**
 * "تم الدفع" (wallet), once the final invoice is out (else 409 FINAL_INVOICE_NOT_READY): the screenshot is optional
 * (null = none). The order's payment becomes transfer.
 */
export async function reportPayment(orderId: number, photoUri: string | null): Promise<CustomerOrder> {
  const form = new FormData();
  if (photoUri) await appendImage(form, 'photo', photoUri);
  const { data } = await api.post<CustomerOrder>(`/api/v1/orders/${orderId}/payment-proof`, form, { ...multipart(), timeout: 90_000 });
  return data;
}

/** "هدفع كاش عند الاستلام": the order's payment becomes cash and the courier is told. */
export async function payCash(orderId: number): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>(`/api/v1/orders/${orderId}/pay-cash`);
  return data;
}

/** "استلمت الأوردر" after the courier delivered (cash and transfer): delivered → closed. */
export async function confirmReceived(orderId: number): Promise<CustomerOrder> {
  const { data } = await api.post<CustomerOrder>(`/api/v1/orders/${orderId}/received`);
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

/** A product picked from a dashboard shop (snapshot at order time). */
export type StopItem = { productId: number | null; name: string; unitPrice: number; quantity: number; lineTotal: number };

/**
 * Dashboard shop order ("shop-first"): the shop accepts with a prep time, then the order goes to couriers shortly
 * before it's ready. Transfer orders: the customer pays the items to the SHOP's wallet, the shop confirms, and only
 * then the timer starts (wallets are only sent while that payment is awaited).
 */
export type ShopFlow = {
  shopId: number;
  prepMinutes: number | null;
  /** shop_pending: cancelled by the system if the shop hasn't answered by then */
  shopDeadlineAt: string | null;
  shopAcceptedAt: string | null;
  /** when the food should be ready (null while a transfer isn't confirmed) */
  readyAt: string | null;
  releasedAt: string | null;
  rejectReason: string | null;
  paymentReportedAt: string | null;
  paymentProofUrl: string | null;
  paidAt: string | null;
  itemsPaidToShop: boolean;
  walletVodafoneCash: string | null;
  walletInstapay: string | null;
  /** the stop this block is about, its name and the restaurant's answer */
  stopId?: number;
  shopName?: string;
  status?: StopShopStatus | null;
};

/**
 * "حوّلت للمحل": transfer order, that restaurant accepted, not confirmed yet. Screenshot optional. `stopId` = which
 * restaurant was paid (needed when two wait for their money).
 */
export async function reportShopPayment(orderId: number, photoUri: string | null, stopId?: number): Promise<CustomerOrder> {
  const form = new FormData();
  if (photoUri) await appendImage(form, 'photo', photoUri);
  if (stopId != null) form.append('stopId', String(stopId));
  const { data } = await api.post<CustomerOrder>(`/api/v1/orders/${orderId}/shop-payment`, form, { ...multipart(), timeout: 90_000 });
  return data;
}
