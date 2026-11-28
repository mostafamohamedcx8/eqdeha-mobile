/**
 * Shapes of the sample data, written like real API responses so screens can
 * later switch to the backend without changing how they read the data.
 */

export type ApiList<T> = { data: T[]; total: number };
export type ApiItem<T> = { data: T };

export type PaymentMethod = 'cash' | 'wallet';

/* ---------- customer ---------- */

export type CustomerProfile = {
  id: number;
  fullName: string;
  firstName: string;
  phone: string; // 10 digits after +20
  email: string | null;
  photoUrl: string | null;
  points: number;
  unreadNotifications: number;
  memberSince: string;
  ordersCount: number;
};

export type Address = {
  id: number;
  label: string; // "البيت"
  street: string; // "ش. الجمهورية"
  details: string; // "عمارة ١٢، الدور ٣"
  building?: string;
  floor?: string;
  apartment?: string;
  landmark?: string;
  lat: number;
  lng: number;
};

/** Icon keys drawn in components/categoryIcons.tsx */
export type CategoryIcon = 'grill' | 'pharmacy' | 'market' | 'veggies' | 'fish' | 'butcher' | 'clothes' | 'bakery';

/** Mock shop, only for screens not connected yet. The real one is `Shop` in src/api/catalog.ts. */
export type Shop = {
  id: number;
  name: string;
  categoryId: string;
  street: string;
  open: boolean;
  hours: string;
  /** Example text for the order box. */
  orderHint: string;
};

export type MapPlace = { title: string; subtitle: string; lat: number; lng: number };

/* ---------- chat bubble ---------- */

export type ChatMessage = {
  id: string;
  from: 'me' | 'them' | 'system';
  text?: string;
  /** Local photo URI, or `placeholder` for the sample photo in the design. */
  image?: string;
  imageCaption?: string;
  time?: string;
  /** System cards in the courier chat: invoice sent / goods picked up. */
  variant?: 'invoice' | 'unlock';
  /** System line about an invoice: tappable when the screen passes `onOpenInvoice`. */
  invoiceId?: number;
  /** System line that opens the final invoice (tappable when the screen passes `onOpenFinalInvoice`). */
  link?: 'final_invoice';
  invoice?: { total: number; count: number };
  /** My messages: sending → sent → read, or failed (tap to retry). */
  status?: 'sending' | 'failed' | 'sent' | 'read';
};

/* ---------- notifications / history / profile ---------- */

export type NotificationKind = 'invoice' | 'order' | 'offer' | 'chat' | 'money' | 'pending' | 'cancel';

export type OrderStatus = 'on_the_way' | 'searching' | 'delivered' | 'cancelled';

export type OrderAction = { label: string; to: '/tracking' | '/chat' | '/offers' | '/final-invoice' | '/delivered' | 'reorder' };

export type OrderHistoryItem = {
  id: number;
  tab: 'now' | 'past' | 'cancel';
  kind: 'shops' | 'anything';
  date: string;
  title: string;
  detail: string;
  status: OrderStatus;
  statusLabel: string;
  totalLabel: string;
  total: number;
  shopIds: number[];
  primary: OrderAction;
  secondary?: OrderAction;
};

export type CustomerDetails = {
  fullName: string;
  email: string;
  dob: { day: string; month: string; year: string };
  gender: 'male' | 'female';
  secondPhone: string;
  photoUri: string | null;
};
