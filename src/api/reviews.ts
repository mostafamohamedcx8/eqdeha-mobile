import type { PageResponse } from './catalog';
import { api } from './client';

/*
 * Courier reviews — mirrors the backend RatingDtos. A customer reads any courier's (`/couriers/{id}/…`);
 * a courier reads only their own (`/courier/me/…`).
 */

export type ReviewTag = { code: string; label: string };

export type ReviewSummary = {
  courierId: number;
  name: string;
  photoUrl: string | null;
  vehicleType: string | null;
  vehicleColor: string | null;
  /** yyyy-MM-dd (account created) */
  memberSince: string;
  ratingAvg: number | null;
  ratingCount: number;
  deliveredOrders: number;
  /** delivered ÷ accepted, 0..1; null when the courier never accepted an order */
  completionRate: number | null;
  /** 5 → 1 */
  starsDistribution: { stars: number; count: number }[];
  tagCounts: (ReviewTag & { count: number })[];
};

export type ReviewItem = {
  id: number;
  /** first name + initial only, e.g. "أحمد م." */
  customerName: string;
  stars: number;
  tags: ReviewTag[];
  comment: string | null;
  createdAt: string;
};

export type ReviewFilter = 'all' | 'positive' | 'negative';

/** `courierId` null = my own reviews (courier). */
const base = (courierId: number | null) => (courierId == null ? '/api/v1/courier/me/reviews' : `/api/v1/couriers/${courierId}/reviews`);

/** Cached 5 min on the server, refreshed on a new rating. */
export async function getReviewSummary(courierId: number | null): Promise<ReviewSummary> {
  const { data } = await api.get<ReviewSummary>(`${base(courierId)}/summary`);
  return data;
}

export async function getReviews(courierId: number | null, filter: ReviewFilter, page = 0, size = 20): Promise<PageResponse<ReviewItem>> {
  const { data } = await api.get<PageResponse<ReviewItem>>(base(courierId), { params: { filter, page, size } });
  return data;
}
