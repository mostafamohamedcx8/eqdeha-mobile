/**
 * Shops per order. The real limit is the backend's `max_shops_per_order` (default 5): it isn't exposed by any
 * endpoint yet, so the app caps the list at the default and the server still answers TOO_MANY_SHOPS above it.
 */
export const MAX_SHOPS = 5;

/** "+ / −" step of the anything-order fee. */
export const FEE_STEP = 5;
