import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { AppNotificationDto } from '@/api/notifications';
import { AppMiniLogo } from '@/components/icons';
import { AppText, BackButton, ScreenContainer, useDesignInsets } from '@/components/ui';
import { agoText, notificationKind, notificationTarget } from '@/features/notifications/notificationView';
import { NOTIFICATION_KINDS } from '@/mocks/notifications';
import { useNotifications } from '@/store/notifications';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { goBack } from '@/utils/nav';

/** Lock-screen look of the two newest notifications (the dark strip in the design) — dev preview only. */
function PushPreviewStrip({ items }: { items: AppNotificationDto[] }) {
  const inset = useDesignInsets();
  return (
    <View style={[styles.pushStrip, { paddingTop: inset.top(46) }]}>
      <AppText size={fontSize.sm} weight="semibold" color={colors.pushHint} style={styles.pushHint}>
        كده هتظهر على شاشة الموبايل (معاينة للتطوير)
      </AppText>
      {items.slice(0, 2).map((p) => (
        <View key={p.id} style={styles.push}>
          <AppMiniLogo />
          <View style={styles.flex}>
            <View style={styles.pushHead}>
              <AppText size={fontSize.sm} weight="bold" color={colors.textMuted}>
                اقضيها
              </AppText>
              <AppText size={fontSize.xs} color={colors.textMuted}>
                {agoText(p.createdAt)}
              </AppText>
            </View>
            <AppText size={fontSize.body} weight="extrabold">
              {p.title}
            </AppText>
            <AppText size={fontSize.body2}>{p.body}</AppText>
          </View>
        </View>
      ))}
    </View>
  );
}

function NotificationRow({ n, onPress }: { n: AppNotificationDto; onPress: () => void }) {
  const k = NOTIFICATION_KINDS[notificationKind(n.type)];
  const unread = !n.read;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.card, unread && styles.cardUnread]}>
      <View style={[styles.icon, { backgroundColor: k.bg }]}>
        <AppText size={fontSize.h4} weight="extrabold" color={k.fg}>
          {k.glyph}
        </AppText>
      </View>
      <View style={styles.flex}>
        <AppText size={fontSize.body} weight="extrabold">
          {n.title}
        </AppText>
        <AppText size={fontSize.body2} lineHeight={1.5} color={colors.textMuted}>
          {n.body}
        </AppText>
        <AppText size={fontSize.xs} color={colors.placeholder}>
          {agoText(n.createdAt)}
        </AppText>
      </View>
      {unread ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

/** 17-Notifications: GET /api/v1/notifications (new ones arrive live). Tapping one marks it read and opens its screen. */
export default function NotificationsScreen() {
  const inset = useDesignInsets();
  const role = useSession((s) => (s.user?.role === 'courier' ? 'courier' : 'customer'));
  const { items, unreadCount, loading, loadingMore, error, load, loadMore, markRead, markAllRead } = useNotifications();

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const preview = __DEV__ && !!items?.length;

  return (
    <ScreenContainer
      statusBar={preview ? 'light' : 'dark'}
      onEndReached={loadMore}
      header={
        <>
          {preview ? <PushPreviewStrip items={items ?? []} /> : null}
          <View style={[styles.titleRow, !preview && { paddingTop: inset.top(52) }]}>
            <View style={styles.titleStart}>
              <BackButton tone="onLight" onPress={() => goBack('/home')} />
              <AppText size={fontSize.h3} weight="extrabold">
                الإشعارات
              </AppText>
            </View>
            {unreadCount > 0 ? (
              <Pressable onPress={markAllRead} accessibilityRole="button" style={styles.readAll}>
                <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
                  اعتبرها كلها مقروءة
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </>
      }
      contentStyle={styles.list}>
      {items == null && loading ? <ActivityIndicator color={colors.primary} /> : null}
      {error && items == null ? (
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {error}
        </AppText>
      ) : null}
      {items?.length === 0 ? (
        <AppText size={fontSize.body} color={colors.textMuted} center style={styles.empty}>
          مفيش إشعارات لسه. هنبلغك هنا بكل جديد في طلباتك.
        </AppText>
      ) : null}
      {items?.map((n) => (
        <NotificationRow
          key={n.id}
          n={n}
          onPress={() => {
            markRead(n.id);
            const to = notificationTarget(n, role);
            if (to) router.push(to);
          }}
        />
      ))}
      {loadingMore ? <ActivityIndicator color={colors.primary} /> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pushStrip: { backgroundColor: colors.text, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.md },
  pushHint: { marginHorizontal: spacing.xs, marginBottom: spacing.xxs },
  push: { flexDirection: 'row', gap: spacing.ml, paddingVertical: spacing.ml, paddingHorizontal: spacing.lg, borderRadius: radii.card, backgroundColor: colors.pushBg },
  pushHead: { flexDirection: 'row', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.xxl, paddingHorizontal: spacing.xxl, paddingBottom: spacing.md },
  titleStart: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  readAll: { height: 36, paddingHorizontal: spacing.lg, justifyContent: 'center' },
  list: { paddingHorizontal: spacing.xxl, paddingBottom: spacing.s24, gap: spacing.md },
  empty: { paddingVertical: 48 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.button,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surface,
  },
  cardUnread: { borderColor: colors.accent },
  icon: { width: 42, height: 42, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
});
