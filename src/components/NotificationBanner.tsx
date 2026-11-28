import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BellIcon } from '@/components/icons';
import { AppText } from '@/components/ui';
import { notificationTarget } from '@/features/notifications/notificationView';
import { useNotificationBanner } from '@/realtime/notificationAlerts';
import { useNotifications } from '@/store/notifications';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';

const SHOW_MS = 5000;

/**
 * In-app pop-up for a new notification when the system one can't be used (web, or notifications refused):
 * slides down from the top, hides after 5 s; tapping opens its target and marks it read.
 * Mounted once in app/_layout.tsx.
 */
export function NotificationBanner() {
  const n = useNotificationBanner((s) => s.current);
  const hide = useNotificationBanner((s) => s.hide);
  const role = useSession((s) => (s.user?.role === 'courier' ? 'courier' : 'customer'));
  const insets = useSafeAreaInsets();
  const [y] = useState(() => new Animated.Value(-160));

  useEffect(() => {
    if (!n) return;
    Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
    const t = setTimeout(() => {
      Animated.timing(y, { toValue: -160, duration: 220, useNativeDriver: true }).start(() => hide());
    }, SHOW_MS);
    return () => clearTimeout(t);
  }, [n, y, hide]);

  if (!n) return null;

  const open = () => {
    useNotifications.getState().markRead(n.id);
    y.setValue(-160); // the next one slides in again
    hide();
    const to = notificationTarget(n, role);
    if (to) router.push(to);
  };

  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + spacing.sm, transform: [{ translateY: y }] }]}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${n.title}. ${n.body}`} style={styles.card}>
        <View style={styles.icon}>
          <BellIcon size={20} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <AppText size={fontSize.body} weight="extrabold" numberOfLines={1}>
            {n.title}
          </AppText>
          <AppText size={fontSize.body2} color={colors.textMuted} numberOfLines={2}>
            {n.body}
          </AppText>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { position: 'absolute', start: spacing.lg, end: spacing.lg, zIndex: 1000, elevation: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ml,
    padding: spacing.lg,
    borderRadius: radii.input,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
});
