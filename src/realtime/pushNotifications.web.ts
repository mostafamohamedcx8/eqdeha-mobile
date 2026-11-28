/*
 * Web stand-in for expo-notifications (see pushNotifications.ts). Web has no system notifications in this app:
 * every caller checks Platform.OS first, so these only need to exist and do nothing.
 */
import type * as Native from 'expo-notifications';

export type NotificationResponse = Native.NotificationResponse;

export const AndroidImportance = { MAX: 5 } as unknown as typeof Native.AndroidImportance;
export const AndroidNotificationVisibility = { PUBLIC: 1 } as unknown as typeof Native.AndroidNotificationVisibility;

const denied = { granted: false, canAskAgain: false } as Awaited<ReturnType<typeof Native.getPermissionsAsync>>;

export const setNotificationHandler: typeof Native.setNotificationHandler = () => {};
export const setNotificationChannelAsync: typeof Native.setNotificationChannelAsync = async () => null;
export const getPermissionsAsync: typeof Native.getPermissionsAsync = async () => denied;
export const requestPermissionsAsync: typeof Native.requestPermissionsAsync = async () => denied;
export const getExpoPushTokenAsync: typeof Native.getExpoPushTokenAsync = async () => {
  throw new Error('Push notifications are not available on web');
};
export const scheduleNotificationAsync: typeof Native.scheduleNotificationAsync = async () => {
  throw new Error('System notifications are not available on web');
};
export const getLastNotificationResponse: typeof Native.getLastNotificationResponse = () => null;
export const clearLastNotificationResponse: typeof Native.clearLastNotificationResponse = () => {};
export const addNotificationResponseReceivedListener: typeof Native.addNotificationResponseReceivedListener = () => ({
  remove: () => {},
});
