import * as Location from 'expo-location';
import * as Notifications from '@/realtime/pushNotifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import type { NotificationSocketMessage } from '@/api/notifications';
import { notificationTarget } from '@/features/notifications/notificationView';
import { useCourier } from '@/store/courier';
import { useNotifications } from '@/store/notifications';
import { usePoints } from '@/store/points';
import { useSession } from '@/store/session';
import { showErrorPopup } from '@/utils/alert';
import { resetTo } from '@/utils/nav';

import { alertNotification, notificationFromResponse, registerForPush } from './notificationAlerts';
import { DEST, socket, SOCKET_URL, useSocketEvent, useSocketStatus, type OrderSocketMessage } from './socket';

/** How often an online courier reports where they are (memory only on the server; feed distance + live tracking). */
const LOCATION_EVERY_MS = 15_000;

type SessionMessage = { event: 'SESSION_REPLACED' | 'SESSION_ENDED'; code: string; message: string; at: string };

const SESSION_TEXT: Record<string, string> = {
  SESSION_REPLACED: 'اتعمل تسجيل دخول لحسابك من جهاز تاني',
  SESSION_ENDED: 'انتهت جلستك، سجّل دخول تاني',
  TOKEN_INVALID: 'انتهت جلستك، سجّل دخول تاني',
};

/**
 * Keeps the WebSocket open while a customer or an approved courier is signed in, reconnects when the app comes
 * back to the foreground, signs out when the server ends the session, and sends an online courier's location.
 * Renders nothing — mount it once in the root layout.
 */
export function RealtimeProvider() {
  const token = useSession((s) => s.token);
  const user = useSession((s) => s.user);
  const status = useSocketStatus();
  const ended = useRef(false);

  // customers, and couriers who can work (an applicant's limited token is refused on CONNECT anyway)
  const allowed =
    !!token && !!user && (user.role === 'customer' || (user.role === 'courier' && user.courier?.approvalStatus === 'approved'));

  useEffect(() => {
    if (!allowed || !token) {
      socket.stop();
      return;
    }
    ended.current = false;
    socket.start(SOCKET_URL, token);
  }, [allowed, token]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') socket.wake();
    });
    return () => sub.remove();
  }, []);

  /** The server ended this login (new login elsewhere, logout, password reset): tell the user, sign out. */
  const endSession = (code: string, message?: string) => {
    if (ended.current) return;
    ended.current = true;
    socket.stop();
    showErrorPopup(message || SESSION_TEXT[code] || SESSION_TEXT.SESSION_ENDED, 'اتقفلت الجلسة', () => {
      useSession
        .getState()
        .signOut()
        .finally(() => resetTo('/login'));
    });
  };

  useSocketEvent<SessionMessage>(allowed ? DEST.session : null, (m) => endSession(m.event ?? m.code, m.message));

  // Notifications: the bell count right after sign-in, then every new one live; cleared on sign-out.
  useEffect(() => {
    if (allowed) useNotifications.getState().load();
    else {
      useNotifications.getState().clear();
      usePoints.getState().clear(); // the next account must not see these
    }
  }, [allowed, token]);
  useSocketEvent<NotificationSocketMessage>(allowed ? DEST.notifications : null, (m) => {
    if (!m.notification) return;
    useNotifications.getState().received(m.notification, m.unreadCount);
    alertNotification(m.notification); // pop-up + sound, like other apps
  });
  // An order was closed: the server marked its notifications read → refresh the list + bell count.
  useSocketEvent<OrderSocketMessage>(allowed ? DEST.orders : null, (m) => {
    if (m.event === 'STATUS_CHANGED' && m.status === 'closed') useNotifications.getState().load();
  });

  // Signed in: notification permission (Android 13+ / iOS) + this phone's push token to the backend, so
  // notifications reach the phone with sound even when the app is closed.
  useEffect(() => {
    if (allowed) registerForPush();
  }, [allowed, token]);

  // Tapping a system notification → mark it read and open its target (order, wallet…).
  const role = user?.role === 'courier' ? 'courier' : 'customer';
  useEffect(() => {
    if (Platform.OS === 'web' || !allowed) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      const n = notificationFromResponse(r);
      if (!n) return;
      useNotifications.getState().markRead(n.id);
      const to = notificationTarget(n, role);
      if (to) router.push(to);
    };
    // the tap that opened the app from fully closed
    const first = Notifications.getLastNotificationResponse();
    if (first) {
      open(first);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [allowed, role]);

  useEffect(() => {
    socket.onAuthFailure = (f) => endSession(f.code);
    return () => {
      socket.onAuthFailure = null;
    };
  });

  // Online courier → location every LOCATION_EVERY_MS while connected and the app is open.
  const isCourier = allowed && user?.role === 'courier';
  const online = useCourier((s) => s.online);
  const sendLocation = isCourier && online && status === 'connected';
  useEffect(() => {
    if (!sendLocation) return undefined;
    let cancelled = false;
    const report = async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted || cancelled) return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) socket.send(DEST.courierLocation, { lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {
        // no fix right now — try again next tick
      }
    };
    // ask once per online session; later ticks only check
    Location.requestForegroundPermissionsAsync()
      .catch(() => null)
      .finally(report);
    const t = setInterval(report, LOCATION_EVERY_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [sendLocation]);

  return null;
}
