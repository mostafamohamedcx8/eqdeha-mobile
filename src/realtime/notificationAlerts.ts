import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from '@/realtime/pushNotifications';
import { AndroidImportance, AndroidNotificationVisibility } from '@/realtime/pushNotifications';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { registerDevice, unregisterDevice } from '@/api/devices';
import type { AppNotificationDto } from '@/api/notifications';
import { useSession } from '@/store/session';

/*
 * Pop-up + sound for notifications:
 * - App CLOSED / in the background: server push (backend → Expo Push → FCM / APNs). The phone registers its Expo
 *   push token after sign-in (POST /api/v1/devices) and removes it on sign-out. Needs a development / store build
 *   with an EAS project id (Expo Go on Android can't receive server push).
 * - App OPEN: the WebSocket notification is shown at once as an on-device notification (banner + sound).
 *   The same notification may also arrive by push → shown only once (ids remembered in `shown`).
 * - Web, or notifications refused: an in-app banner (NotificationBanner) + a short beep (web).
 */

const CHANNEL = 'alerts';

/** Notification ids already shown on this phone (WebSocket and push can both deliver the same one). */
const shown = new Set<number>();
const remember = (id: number | undefined) => {
  if (id == null) return false;
  if (shown.has(id)) return true;
  shown.add(id);
  if (shown.size > 200) shown.delete(shown.values().next().value as number);
  return false;
};

/** Our notification id inside a system notification (on-device: `notification.id`; push: `notificationId`). */
function idOf(data: unknown): number | undefined {
  const d = data as { notificationId?: number; notification?: { id?: number } } | undefined;
  return d?.notificationId ?? d?.notification?.id;
}

// Show the system banner + sound even while the app is in front — once per notification.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const id = idOf(n.request.content.data);
      const trigger = n.request.trigger as { type?: string } | null;
      const fromPush = trigger?.type === 'push';
      // a push for a notification the WebSocket already showed → silent
      const duplicate = fromPush ? remember(id) : false;
      return { shouldShowBanner: !duplicate, shouldShowList: !duplicate, shouldPlaySound: !duplicate, shouldSetBadge: false };
    },
  });
}

let ready: Promise<boolean> | null = null;

/** Android channel (high importance = heads-up + sound) and the permission (asked once, after sign-in). */
export function setupNotificationAlerts(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  ready ??= (async () => {
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: 'إشعارات الطلبات',
          importance: AndroidImportance.MAX,
          // no `sound` = the phone's normal notification sound. A channel's sound must be a FILE bundled in the app
          // (expo-notifications "sounds"), so 'default' was looked up as a file named "default" and logged an error.
          vibrationPattern: [0, 250, 150, 250],
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        });
      }
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return true;
      if (!current.canAskAgain) return false;
      return (await Notifications.requestPermissionsAsync()).granted;
    } catch {
      return false;
    }
  })();
  return ready;
}

/* ---------------------------------------------------------------- server push (app closed) */

/** This phone's Expo push token once registered (sent to the backend). */
let pushToken: string | null = null;

const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
  Constants.easConfig?.projectId;

/**
 * After sign-in: get the Expo push token and register it (POST /api/v1/devices). Skipped on web, simulators,
 * without permission, or without an EAS project id (run `eas init` once). Never throws.
 */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    if (!(await setupNotificationAlerts())) return;
    const id = projectId();
    if (!id) {
      if (__DEV__) console.warn('Push: no EAS projectId in app.json (run `eas init`) — phone push is off');
      return;
    }
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    pushToken = data;
    await registerDevice(data, Platform.OS === 'ios' ? 'ios' : 'android');
  } catch (e) {
    if (__DEV__) console.warn('Push registration failed', e);
  }
}

// Sign-out: this phone stops getting the account's push notifications (uses the token being dropped).
useSession.subscribe((s, prev) => {
  if (prev.token && !s.token && pushToken) {
    unregisterDevice(pushToken, prev.token).catch(() => {});
  }
});

/* ---------------------------------------------------------------- app open (WebSocket) */

/** In-app banner state (web / no permission). */
type BannerState = { current: AppNotificationDto | null; show: (n: AppNotificationDto) => void; hide: () => void };
export const useNotificationBanner = create<BannerState>((set) => ({
  current: null,
  show: (current) => set({ current }),
  hide: () => set({ current: null }),
}));

/** Pop-up + sound for one new notification that came over the WebSocket (skipped if a push showed it already). */
export async function alertNotification(n: AppNotificationDto): Promise<void> {
  if (remember(n.id)) return;
  const system = await setupNotificationAlerts();
  if (system) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: { title: n.title, body: n.body, sound: 'default', data: { notification: n } },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
      });
      return;
    } catch {
      // fall back to the in-app banner
    }
  }
  useNotificationBanner.getState().show(n);
  beep();
}

/** Short two-tone chime on web (no sound file needed). */
function beep() {
  if (Platform.OS !== 'web') return;
  try {
    const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch {
    // the browser blocked audio (no user interaction yet) — the banner still shows
  }
}

/**
 * What a tapped system notification points to: an on-device one carries the whole notification; a server push
 * carries {notificationId, type, linkType, linkId}. Null for anything else.
 */
export function notificationFromResponse(r: Notifications.NotificationResponse | null): AppNotificationDto | null {
  const content = r?.notification.request.content;
  const data = content?.data as
    | { notification?: AppNotificationDto; notificationId?: number; type?: string; linkType?: string | null; linkId?: number | null }
    | undefined;
  if (data?.notification) return data.notification;
  if (data?.notificationId == null || !data.type) return null;
  return {
    id: data.notificationId,
    type: data.type,
    title: content?.title ?? '',
    body: content?.body ?? '',
    linkType: data.linkType ?? null,
    linkId: data.linkId ?? null,
    read: false,
    createdAt: new Date().toISOString(),
  };
}
