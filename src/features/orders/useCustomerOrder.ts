import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage } from '@/api/client';
import { getInvoices, getOrder, type CustomerOrder, type Invoice } from '@/api/orders';
import { DEST, type OrderSocketMessage, usePollInterval, useSocketEvent } from '@/realtime/socket';
import { useActiveOrder } from '@/store/activeOrder';

/** HTTP re-read of an open order screen while the WebSocket is down (it's 30 s while the socket is up). */
export const ORDER_POLL_MS = 5_000;

type State = { order: CustomerOrder | null; invoices: Invoice[]; error: string | null; loading: boolean };

/**
 * One-at-a-time loader: a call that arrives while a load runs is not dropped — one more load follows,
 * so a push received mid-request is never lost.
 */
export function useSerialLoader(fn: () => Promise<void>) {
  const busy = useRef(false);
  const again = useRef(false);
  return useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        await fn();
      } while (again.current);
    } finally {
      busy.current = false;
    }
  }, [fn]);
}

/**
 * The customer's order `id` (+ its invoices when `withInvoices`). Re-read on every WebSocket event about it
 * (`/user/queue/orders`), and over HTTP while focused when `poll` (5 s without socket, 30 s with).
 * Keeps the last good data on screen if a refresh fails.
 */
export function useCustomerOrder(id: number | null, { poll = true, withInvoices = false } = {}) {
  const [state, setState] = useState<State>({ order: null, invoices: [], error: null, loading: true });
  const setOrderId = useActiveOrder((s) => s.setOrderId);
  const every = usePollInterval(ORDER_POLL_MS);

  const fetchOnce = useCallback(async () => {
    if (id == null) return;
    try {
      const [order, invoices] = await Promise.all([getOrder(id), withInvoices ? getInvoices(id) : Promise.resolve([])]);
      setState({ order, invoices, error: null, loading: false });
    } catch (e) {
      setState((s) => ({ ...s, error: errorMessage(e), loading: false }));
    }
  }, [id, withInvoices]);
  const load = useSerialLoader(fetchOnce);

  useEffect(() => {
    if (id != null) setOrderId(id);
  }, [id, setOrderId]);

  useSocketEvent<OrderSocketMessage>(id != null ? DEST.orders : null, (m) => {
    if (m.orderId === id) load();
  });

  useFocusEffect(
    useCallback(() => {
      load();
      if (!poll) return undefined;
      const t = setInterval(load, every);
      return () => clearInterval(t);
    }, [load, poll, every]),
  );

  /** Replace the order with a fresher copy (e.g. the response of an action). */
  const setOrder = useCallback((order: CustomerOrder) => setState((s) => ({ ...s, order })), []);

  return { ...state, reload: load, setOrder };
}

/** `?id=` route param → number; falls back to the last order opened in this session. */
export function useOrderIdParam(raw: string | string[] | undefined): number | null {
  const last = useActiveOrder((s) => s.orderId);
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(v) && v > 0 ? v : last;
}
