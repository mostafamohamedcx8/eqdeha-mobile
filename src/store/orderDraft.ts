import { create } from 'zustand';

import type { Shop } from '@/api/catalog';
import type { DropoffBody, OrderScope, PaymentMethod } from '@/api/orders';
import { MAX_SHOPS, MAX_SHOPS_WITH_RESTAURANT } from '@/features/orders/limits';

/** A shop picked from GET /api/v1/shops (snapshot for 07-ShopOrder) + what the customer wants from it. */
/**
 * A picked shop + what the customer wants from it. `managed` = a dashboard shop (restaurant): it prepares the order
 * first, may share it with ONE other shop only, and the customer may pick its products (`cart`, then the note / voice
 * are optional).
 */
export type DraftShop = {
  shopId: number;
  name: string;
  categoryName: string;
  street: string;
  note: string;
  voice: DraftVoice | null;
  managed: boolean;
  cart: CartLine[];
};

/** One picked product of a dashboard shop. */
export type CartLine = { productId: number; name: string; price: number; qty: number };

/** addShop: ok · full (max shops) · pair (a restaurant + one other shop at most) */
export type AddShopResult = 'ok' | 'full' | 'pair';

/** A recording made on this phone, not uploaded yet (uploaded when the order is sent). */
export type DraftVoice = { uri: string; durationSec: number };

/**
 * Delivery address chosen on 09-MapPick (sent as the order's `dropoff`). address + building + floor are required.
 * lat/lng null = typed without the map (allowed for shops orders only).
 */
export type DraftDropoff = {
  lat: number | null;
  lng: number | null;
  /** street / area under the pin */
  address: string;
  building: string;
  floor: string;
  apartment: string;
  landmark: string;
};

/** A delivery address that has a map point (needed by anything orders). */
export type LocatedDropoff = DraftDropoff & { lat: number; lng: number };
export const hasPoint = (d: DraftDropoff | null): d is LocatedDropoff => d != null && d.lat != null && d.lng != null;

/** The order's `dropoff` body (no lat/lng when the address was typed without the map). */
export const toDropoffBody = (d: DraftDropoff): DropoffBody => ({
  lat: d.lat,
  lng: d.lng,
  address: d.address.trim(),
  building: d.building.trim(),
  floor: d.floor.trim(),
  apartment: d.apartment.trim() || undefined,
  landmark: d.landmark.trim() || undefined,
});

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
  /** recording of the description (anything / anywhere), instead of or as well as `wish` */
  wishVoice: DraftVoice | null;
  /** how many places the courier buys from (≥ 1) */
  places: number;
  /** where to buy, as text (no map) */
  pickupText: string;
  pickup: DraftPickup | null;
  /* "order from anywhere": where to buy = a map point (`pickup`) + the detailed address text */
  buyDetails: string;
  /** the fee the customer offers; null until the range is known */
  offer: number | null;
  range: FeeRange | null;
  /* shared */
  payment: PaymentMethod;
  /** kept after an order is placed, so the next order starts with the same address */
  delivery: DraftDropoff | null;

  addShop: (shop: Pick<Shop, 'id' | 'name' | 'categoryName' | 'street' | 'managed'>) => AddShopResult;
  /** set a product's quantity in a dashboard shop's cart (0 = remove) */
  setQty: (shopId: number, product: { id: number; name: string; price: number }, qty: number) => void;
  removeShop: (shopId: number) => void;
  setShopNote: (shopId: number, note: string) => void;
  setShopVoice: (shopId: number, voice: DraftVoice | null) => void;
  setScope: (v: OrderScope) => void;
  setWish: (v: string) => void;
  setWishVoice: (v: DraftVoice | null) => void;
  setPlaces: (n: number) => void;
  setPickupText: (v: string) => void;
  setPickup: (v: DraftPickup) => void;
  setBuyDetails: (v: string) => void;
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
  wishVoice: null,
  places: 1,
  pickupText: '',
  pickup: null,
  buyDetails: '',
  offer: null,
  range: null,
  payment: 'cash',
  delivery: null,

  addShop: (shop) => {
    const { shops } = get();
    if (shops.some((s) => s.shopId === shop.id)) {
      // already in the order: refresh the "has a dashboard" flag (the shop may have got its account since)
      set({ shops: shops.map((s) => (s.shopId === shop.id ? { ...s, managed: !!shop.managed } : s)) });
      return 'ok';
    }
    // a dashboard shop (restaurant) + ONE other shop at most (dashboard or normal)
    if ((shop.managed || shops.some((s) => s.managed)) && shops.length >= MAX_SHOPS_WITH_RESTAURANT) return 'pair';
    if (shops.length >= MAX_SHOPS) return 'full';
    set({
      shops: [
        ...shops,
        { shopId: shop.id, name: shop.name, categoryName: shop.categoryName, street: shop.street, note: '', voice: null, managed: !!shop.managed, cart: [] },
      ],
    });
    return 'ok';
  },
  setQty: (shopId, product, qty) =>
    set((s) => ({
      shops: s.shops.map((x) => {
        if (x.shopId !== shopId) return x;
        const n = Math.max(0, Math.min(50, Math.round(qty)));
        if (n === 0) return { ...x, cart: x.cart.filter((l) => l.productId !== product.id) };
        const line = { productId: product.id, name: product.name, price: product.price, qty: n };
        const has = x.cart.some((l) => l.productId === product.id);
        return { ...x, cart: has ? x.cart.map((l) => (l.productId === product.id ? line : l)) : [...x.cart, line] };
      }),
    })),
  removeShop: (shopId) => set((s) => ({ shops: s.shops.filter((x) => x.shopId !== shopId) })),
  setShopNote: (shopId, note) => set((s) => ({ shops: s.shops.map((x) => (x.shopId === shopId ? { ...x, note } : x)) })),
  setShopVoice: (shopId, voice) => set((s) => ({ shops: s.shops.map((x) => (x.shopId === shopId ? { ...x, voice } : x)) })),
  setScope: (scope) => set({ scope }),
  setWish: (wish) => set({ wish }),
  setWishVoice: (wishVoice) => set({ wishVoice }),
  setPlaces: (places) => set({ places: Math.max(1, Math.round(places)) }),
  setPickupText: (pickupText) => set({ pickupText }),
  setPickup: (pickup) => set({ pickup }),
  setBuyDetails: (buyDetails) => set({ buyDetails }),
  changeOffer: (delta) => set((s) => (s.range && s.offer != null ? { offer: clamp(s.offer + delta, s.range) } : {})),
  // a new range keeps the customer's fee when it still fits, else moves it inside
  setRange: (range) => set((s) => ({ range, offer: range ? clamp(s.offer ?? range.min, range) : null })),
  setPayment: (payment) => set({ payment }),
  setDelivery: (delivery) => set({ delivery }),
  reset: () => set({ shops: [], wish: '', wishVoice: null, places: 1, pickupText: '', pickup: null, buyDetails: '', offer: null, range: null }),
}));
