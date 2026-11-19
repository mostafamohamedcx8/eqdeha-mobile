import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { errorMessage } from '@/api/client';
import { getCourierOrder, getOrderInvoices, type CourierOrder } from '@/api/courier';
import type { Invoice } from '@/api/orders';
import { ORDER_POLL_MS, useSerialLoader } from '@/features/orders/useCustomerOrder';
import { DEST, type OrderSocketMessage, usePollInterval, useSocketEvent } from '@/realtime/socket';

type State = { order: CourierOrder | null; invoices: Invoice[]; error: string | null; loading: boolean; gone: boolean };

/**
 * My order `id` + its invoices. Re-read on every WebSocket event about it (customer cancel, …) and over HTTP while
 * focused (5 s without socket, 30 s with). `gone` = 404: the order isn't mine any more (given back / cleared).
 */
export function useCourierOrder(id: number | null, { poll = true } = {}) {
  const [state, setState] = useState<State>({ order: null, invoices: [], error: null, loading: true, gone: false });
  const every = usePollInterval(ORDER_POLL_MS);

  const fetchOnce = useCallback(async () => {
    if (id == null) return;
    try {
      const order = await getCourierOrder(id);
      // the invoices endpoint is only for the order's current courier; skip it for ended orders
      const invoices = order.status === 'cancelled' ? [] : await getOrderInvoices(id).catch(() => [] as Invoice[]);
      setState({ order, invoices, error: null, loading: false, gone: false });
    } catch (e) {
      const status = (e as { status?: number | null }).status;
      setState((s) => ({ ...s, error: errorMessage(e), loading: false, gone: status === 404 }));
    }
  }, [id]);
  const load = useSerialLoader(fetchOnce);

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

  const setOrder = useCallback((order: CourierOrder) => setState((s) => ({ ...s, order })), []);

  return { ...state, reload: load, setOrder };
}

/** `?id=` route param → number (null when missing). */
export function idParam(raw: string | string[] | undefined): number | null {
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(v) && v > 0 ? v : null;
}
