import { api } from './client';

/** GET /api/v1/categories item — mirrors the backend CategoryResponse. */
export type Category = {
  id: number;
  name: string;
  /** predefined icon drawn by the app (e.g. "grill"); may be null when an image is uploaded */
  iconKey: string | null;
  /** uploaded icon image, relative path (use fileUrl()) */
  iconUrl: string | null;
  /** #RRGGBB */
  color: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
};

/** Active categories, already in the admin's order (sortOrder). Any logged-in account. */
export async function getCategories(): Promise<Category[]> {
  const { data } = await api.get<Category[]>('/api/v1/categories');
  return data;
}

/** Paginated list — mirrors the backend PageResponse. */
export type PageResponse<T> = {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
};

/** GET /api/v1/shops item — mirrors the backend ShopResponse. */
export type Shop = {
  id: number;
  categoryId: number;
  categoryName: string;
  name: string;
  /** relative path (use fileUrl()), may be null */
  photoUrl: string | null;
  street: string;
  lat: number;
  lng: number;
  /** "HH:mm" Cairo time. closesAt < opensAt = past midnight, equal = open 24h */
  opensAt: string;
  closesAt: string;
  /** the admin's manual open/closed switch */
  isOpen: boolean;
  /** switch on AND Cairo time now inside the opening hours */
  openNow: boolean;
  /**
   * "In an order": my newest ACTIVE order (new … to_customer) that has this shop. Missing / null = none —
   * delivered, closed, cancelled and expired orders don't count.
   */
  activeOrderId?: number | null;
  /** the shop has its own dashboard: it gets the order first (prep time), must be ordered ALONE, and may list products */
  managed?: boolean;
  /** GET /shops/{id} of a managed shop: its available products (missing on the list) */
  products?: Product[];
};

export type ShopsQuery = {
  /** omitted = shops of every active category */
  categoryId?: number;
  /** part of the shop name or street (server-side contains search) */
  q?: string;
  /** true = restaurants (dashboard shops) only; omitted / false = normal shops only (they never mix in one list) */
  managed?: boolean;
  page?: number;
  size?: number;
};

/** Shops of active categories, sorted by name. Unknown / inactive categoryId → 404 CATEGORY_NOT_FOUND. */
export async function getShops(query: ShopsQuery): Promise<PageResponse<Shop>> {
  const { data } = await api.get<PageResponse<Shop>>('/api/v1/shops', { params: query });
  return data;
}

/** One shop; 404 SHOP_NOT_FOUND when deleted or its category is hidden. */
export async function getShop(id: number): Promise<Shop> {
  const { data } = await api.get<Shop>(`/api/v1/shops/${id}`);
  return data;
}

/** A dashboard shop's product (GET /api/v1/shops/{id} → products). */
export type Product = {
  id: number;
  shopId: number;
  name: string;
  description: string | null;
  price: number;
  /** relative path (use fileUrl()), may be null */
  photoUrl: string | null;
  isAvailable: boolean;
  sortOrder: number;
};
