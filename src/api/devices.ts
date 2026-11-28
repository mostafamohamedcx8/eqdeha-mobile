import { api } from './client';

/*
 * Phone push notifications: the app sends its Expo push token after sign-in (one phone per account on the
 * server) and removes it when the user signs out. `authToken` lets sign-out use the token that is being dropped.
 */

export async function registerDevice(token: string, platform: 'android' | 'ios'): Promise<void> {
  await api.post('/api/v1/devices', { token, platform });
}

export async function unregisterDevice(token: string, authToken?: string): Promise<void> {
  await api.delete('/api/v1/devices', {
    data: { token },
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
  });
}
