import { create } from 'zustand';

import type { Shop } from '@/api/catalog';
import type { OrderScope, PaymentMethod } from '@/api/orders';
import { MAX_SHOPS } from '@/features/orders/limits';

/** A shop picked from GET /api/v1/shops (snapshot for 07-ShopOrder) + what the customer wants from it. */
export type DraftShop = { shopId: number; name: string; categoryName: string; street: string; note: string };

/** Delivery point chosen on 09-MapPick (sent as the order's `dropoff`). */
export type DraftDropoff = {
  lat: number;
  lng: number;
  /** street / area under the pin */
  address: string;
  building: string;
  floor: string;
  apartment: string;
  landmark: string;
};

/** Where the courier buys an "anything" order (sent as `pickup`). */
export type DraftPickup = { lat: number; lng: number; address: string };

/** Which point the map screen is choosing. */
export type MapMode = 'start' | 'end';

/** Allowed fee range of an anything order (GET /orders/anything/quote). */
export type FeeRange = { min: number; max: number; distanceKm: number };

type OrderDraftState = {
  /* 07-ShopOrder */
  shops: DraftShop[];
  /* 08-AnyOrder */
  scope: OrderScope;
  wish: string;
  pickup: DraftPickup | null;
  /** the fee the customer offers; null until the range is known */
  offer: number | null;
  range: FeeRange | null;
  /* shared */
  payment: PaymentMethod;
  /** kept after an order is placed, so the next order starts with the same address */
  delivery: DraftDropoff | null;

  addShop: (shop: Pick<Shop, 'id' | 'name' | 'categoryName' | 'street'>) => boolean;
  removeShop: (shopId: number) => void;
  setShopNote: (shopId: number, note: string) => void;
  setScope: (v: OrderScope) => void;
  setWish: (v: string) => void;
  setPickup: (v: DraftPickup) => void;
  changeOffer: (delta: number) => void;
  setRange: (r: FeeRange | null) => void;
  setPayment: (v: PaymentMethod) => void;
  setDelivery: (a: DraftDropoff) => void;
  /** Clear the order (after it's placed / to start over); keeps the delivery address and payment choice. */
  reset: () => void;
};

const clamp = (v: number, r: FeeRange) => Math.min(r.max, Math.max(r.min, v));

/** Order being built (shop order or "anything" order) before it's sent. */
export const useOrderDraft = create<OrderDraftState>((set, get) => ({
  shops: [],
  scope: 'outside',
  wish: '',
  pickup: null,
  offer: null,
  range: null,
  payment: 'cash',
  delivery: null,

  addShop: (shop) => {
    const { shops } = get();
    if (shops.some((s) => s.shopId === shop.id)) return true;
    if (shops.length >= MAX_SHOPS) return false;
    set({ shops: [...shops, { shopId: shop.id, name: shop.name, categoryName: shop.categoryName, street: shop.street, note: '' }] });
    return true;
  },
  removeShop: (shopId) => set((s) => ({ shops: s.shops.filter((x) => x.shopId !== shopId) })),
  setShopNote: (shopId, note) => set((s) => ({ shops: s.shops.map((x) => (x.shopId === shopId ? { ...x, note } : x)) })),
  setScope: (scope) => set({ scope }),
  setWish: (wish) => set({ wish }),
  setPickup: (pickup) => set({ pickup }),
  changeOffer: (delta) => set((s) => (s.range && s.offer != null ? { offer: clamp(s.offer + delta, s.range) } : {})),
  // a new range keeps the customer's fee when it still fits, else moves it inside
  setRange: (range) => set((s) => ({ range, offer: range ? clamp(s.offer ?? range.min, range) : null })),
  setPayment: (payment) => set({ payment }),
  setDelivery: (delivery) => set({ delivery }),
  reset: () => set({ shops: [], wish: '', pickup: null, offer: null, range: null }),
}));
