import { useEffect, useRef, useSyncExternalStore } from 'react';

import { API_BASE_URL } from '@/api/config';

import { StompClient, type SocketStatus } from './stompClient';

/** The one STOMP connection of the app (opened by <RealtimeProvider> while signed in). */
export const socket = new StompClient();

/** ws(s)://host:port/ws from the REST base URL. */
export const SOCKET_URL = `${API_BASE_URL.replace(/^http/, 'ws')}/ws`;

/* Destinations (backend: OrderSubscriptionAuthorizer / WebSocketSessionRegistry) */
export const DEST = {
  /** my orders' events (customer and courier) */
  orders: '/user/queue/orders',
  /** courier feed: ORDER_NEW / ORDER_UPDATED / ORDER_REMOVED */
  courierFeed: '/user/topic/couriers/orders',
  /** SESSION_REPLACED / SESSION_ENDED, then the server closes the socket */
  session: '/user/queue/session',
  /** NOTIFICATION {notification, unreadCount} — every new in-app notification, live */
  notifications: '/user/queue/notifications',
  /** courier → server, every few seconds while online */
  courierLocation: '/app/courier/location',
  /** the courier's live position, for that order's customer */
  location: (orderId: number) => `/topic/orders/${orderId}/location`,
  /** that order's chat: MESSAGE / READ / TYPING (sent per user — only the order's customer and current courier) */
  chat: (orderId: number) => `/user/topic/orders/${orderId}/chat`,
  /** "my chat screen is open": subscribed while the chat is in front (nothing is sent there) → no chat notifications */
  chatOpen: (orderId: number) => `/user/topic/orders/${orderId}/chat-open`,
  /** app → server, no body: "I'm typing" (never stored) */
  typing: (orderId: number) => `/app/orders/${orderId}/typing`,
} as const;

/** backend OrderDtos.OrderSocketMessage */
export type OrderSocketMessage = {
  event:
    | 'ORDER_NEW'
    | 'ORDER_UPDATED'
    | 'ORDER_REMOVED'
    | 'STATUS_CHANGED'
    | 'FEE_CHANGED'
    | 'OFFER_CREATED'
    | 'OFFER_UPDATED'
    | 'OFFER_WITHDRAWN'
    | 'OFFER_ACCEPTED'
    | 'OFFER_REJECTED'
    | 'INVOICE_CREATED'
    | 'DEBT_LIMIT_REACHED'
    | 'PROBLEM_REPORTED'
    | 'RATED'
    | string;
  orderId: number;
  status: string | null;
  offerId: number | null;
  data: unknown;
  at: string;
};

export type LocationMessage = { orderId: number; courierId: number; lat: number; lng: number; at: string };

/** Current connection status (re-renders on change). */
export function useSocketStatus(): SocketStatus {
  return useSyncExternalStore(
    (cb) => socket.onStatus(cb),
    () => socket.status,
    () => socket.status,
  );
}

/**
 * Listen to `destination` while the component is mounted (null = don't). The handler can change every render;
 * the subscription is kept as long as the destination stays the same.
 */
export function useSocketEvent<T = unknown>(destination: string | null, handler: (msg: T) => void) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!destination) return undefined;
    return socket.subscribe(destination, (body) => ref.current(body as T));
  }, [destination]);
}

/** HTTP re-read interval: slow while the socket pushes changes, fast as a fallback when it's down. */
export function usePollInterval(fastMs: number, slowMs = 30_000): number {
  return useSocketStatus() === 'connected' ? slowMs : fastMs;
}
