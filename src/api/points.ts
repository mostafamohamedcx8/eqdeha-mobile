import type { PageResponse } from './catalog';
import { api } from './client';
import type { DebtStatus } from './courier';

/*
 * Points (/api/v1/points) — mirrors the backend PointsDtos. Customer and courier.
 * Redeeming: `redeemPoints` points → `redeemValue` EGP.
 *   customer → a voucher taken off the DELIVERY FEE of their next order (capped at the fee; the rest carries over)
 *   courier  → credit against the debt at once (can go below 0 = credit that covers later commissions, never cash)
 */

export type Voucher = {
  id: number;
  value: number;
  /** reserved = will be taken off order `orderId` */
  status: 'available' | 'reserved';
  orderId: number | null;
  createdAt: string;
};

export type PointsSummary = {
  balance: number;
  redeemPoints: number;
  redeemValue: number;
  canRedeem: boolean;
  /** delivery points = floor(delivery fee × this) */
  pointsPerEgp: number;
  /** customer, for rating the courier */
  pointsPerRating: number;
  /** courier, for a 5-star rating */
  pointsPer5Star: number;
  /** customer: open discounts; courier: [] */
  vouchers: Voucher[];
  availableDiscount: number;
};

export type PointsHistoryItem = {
  id: number;
  /** signed: + earned, − redeemed */
  amount: number;
  reason: 'delivery' | 'rating' | 'gift' | 'redeem';
  orderId: number | null;
  createdAt: string;
};

export type RedeemResult = {
  pointsSpent: number;
  value: number;
  balance: number;
  /** customer */
  voucher: Voucher | null;
  /** courier: net debt after the credit (negative = credit) */
  debt: number | null;
  debtStatus: DebtStatus | null;
};

export async function getPointsSummary(): Promise<PointsSummary> {
  const { data } = await api.get<PointsSummary>('/api/v1/points');
  return data;
}

export async function getPointsHistory(page = 0, size = 20): Promise<PageResponse<PointsHistoryItem>> {
  const { data } = await api.get<PageResponse<PointsHistoryItem>>('/api/v1/points/history', { params: { page, size } });
  return data;
}

/** 409 NOT_ENOUGH_POINTS when the balance is lower than `redeemPoints`. */
export async function redeemPoints(): Promise<RedeemResult> {
  const { data } = await api.post<RedeemResult>('/api/v1/points/redeem', {});
  return data;
}
