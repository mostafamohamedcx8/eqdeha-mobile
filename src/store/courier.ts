import { create } from 'zustand';

import { errorMessage } from '@/api/client';
import { getCourierMe, setAvailability, type CourierMe } from '@/api/courier';
import { courierWalletResponse, type WalletTxn } from '@/mocks/courier';

export type WalletView = 'ok' | 'stop' | 'pend';

type CourierState = {
  /** GET /api/v1/courier/me (null until loaded) */
  me: CourierMe | null;
  meError: string | null;
  online: boolean;
  /** true while PATCH /availability is running */
  switching: boolean;

  /* debt (signed net: negative = credit) & points come from `me`; wallet history / payment proof are still sample data */
  debt: number;
  debtLimit: number;
  transactions: WalletTxn[];
  paymentSubmitted: boolean;
  /** 30-CWallet preview (dev switch); null = real state. */
  walletPreview: WalletView | null;
  points: number;

  loadMe: () => Promise<void>;
  setMe: (me: CourierMe) => void;
  /** Flip online/offline on the server; returns the Arabic error message on failure. */
  setOnline: (online: boolean) => Promise<string | null>;
  /** After a delivery: the new debt from the server's answer. */
  applyDebt: (debt: number, debtStatus: CourierMe['debtStatus']) => void;
  submitPayment: () => void;
  setWalletPreview: (v: WalletView | null) => void;
};

const wallet = courierWalletResponse.data;

/** Courier side of the app: profile, online, debt and points from the backend; wallet history / payment proof still sample. */
export const useCourier = create<CourierState>((set, get) => ({
  me: null,
  meError: null,
  online: false,
  switching: false,
  debt: wallet.debt,
  debtLimit: wallet.stopAt,
  transactions: wallet.transactions,
  paymentSubmitted: false,
  walletPreview: null,
  points: 0,

  loadMe: async () => {
    try {
      get().setMe(await getCourierMe());
    } catch (e) {
      set({ meError: errorMessage(e) });
    }
  },
  setMe: (me) => set({ me, meError: null, online: me.online, debt: me.debt, debtLimit: me.debtLimit, points: me.points }),
  setOnline: async (online) => {
    if (get().switching) return null;
    set({ switching: true });
    try {
      const r = await setAvailability(online);
      set({ online: r.online });
      return null;
    } catch (e) {
      return errorMessage(e);
    } finally {
      set({ switching: false });
    }
  },
  applyDebt: (debt, debtStatus) => set((s) => ({ debt, me: s.me ? { ...s.me, debt, debtStatus } : s.me })),
  submitPayment: () => set({ paymentSubmitted: true, walletPreview: null }),
  setWalletPreview: (walletPreview) => set({ walletPreview }),
}));

/** What the wallet shows: dev preview, or the real state. */
export function walletView(s: Pick<CourierState, 'walletPreview' | 'paymentSubmitted' | 'debt' | 'debtLimit'>): WalletView {
  if (s.walletPreview) return s.walletPreview;
  if (s.paymentSubmitted) return 'pend';
  return s.debt >= s.debtLimit ? 'stop' : 'ok';
}
