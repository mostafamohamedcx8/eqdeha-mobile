import { create } from 'zustand';

type ActiveOrderState = {
  /** Last order opened (12-Tracking, 11-Offers, 13-Chat…) — used when a screen is opened without `?id=`. */
  orderId: number | null;
  setOrderId: (id: number | null) => void;
};

/** The customer's current order id. Order data itself comes from the API (features/orders/useCustomerOrder). */
export const useActiveOrder = create<ActiveOrderState>((set) => ({
  orderId: null,
  setOrderId: (orderId) => set({ orderId }),
}));
