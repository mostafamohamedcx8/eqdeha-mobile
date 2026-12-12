/**
 * Shops per order. The real limit is the backend's `max_shops_per_order` (default 5): it isn't exposed by any
 * endpoint yet, so the app caps the list at the default and the server still answers TOO_MANY_SHOPS above it.
 */
export const MAX_SHOPS = 5;

/** A restaurant (dashboard shop) shares its order with ONE other shop at most (backend SHOP_PAIR_ONLY). */
export const MAX_SHOPS_WITH_RESTAURANT = 2;

/** Fallback "+ / −" step of a negotiable fee; the server sends the real one (`feeStep`, config fee_step = 1 EGP). */
export const FEE_STEP = 1;

/** First backend field error about the delivery address (`dropoff`, `dropoff.building`, `dropoff.lat`…). */
export function dropoffFieldError(fieldErrors: Record<string, string>): string | undefined {
  const key = Object.keys(fieldErrors).find((k) => k === 'dropoff' || k.startsWith('dropoff.'));
  return key ? fieldErrors[key] : undefined;
}
