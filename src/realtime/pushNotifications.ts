/*
 * expo-notifications for the phone. Every file imports it from here, never from 'expo-notifications' directly:
 * on web Metro picks pushNotifications.web.ts instead, because just importing the library on web prints
 * "[expo-notifications] Listening to push token changes is not yet fully supported on web".
 */
export * from 'expo-notifications';
