import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { getMyCourierOrders } from '@/api/courier';
import { OrderCard } from '@/components/OrderCard';
import { AppText, BackButton, Button, Header, ScreenContainer, Segmented } from '@/components/ui';
import { courierHistoryItem, type HistoryAction, type HistoryItem, type HistoryTab } from '@/features/orders/orderView';
import { colors, fontSize, spacing } from '@/theme';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';

/** Newest first; one page is enough for now (paging when couriers have long histories). */
const PAGE_SIZE = 100;

const EMPTY: Record<HistoryTab, string> = {
  now: 'مفيش أوردرات شغال عليها دلوقتي',
  past: 'لسه موصّلتش أوردرات',
  cancel: 'مفيش أوردرات ملغية',
};

/**
 * `/courier-orders` "سجل الأوردرات" (from حسابي): every order the courier took — current / delivered / cancelled —
 * from GET /api/v1/courier/orders/my (reloaded each time the screen opens). Delivered ones show what he earned.
 */
export default function CourierOrdersScreen() {
  const [tab, setTab] = useState<HistoryTab>('past');
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const page = await getMyCourierOrders({ size: PAGE_SIZE });
      setItems(page.items.map(courierHistoryItem));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const list = items?.filter((o) => o.tab === tab) ?? [];
  const count = (t: HistoryTab) => items?.filter((o) => o.tab === t).length ?? 0;
  const earned = items?.filter((o) => o.tab === 'past').reduce((sum, o) => sum + o.total, 0) ?? 0;

  const act = (order: HistoryItem, a: HistoryAction) => {
    const id = String(order.id);
    if (a.kind === 'open') return router.push({ pathname: '/courier-chat', params: { id } });
    if (a.kind === 'invoice') return router.push({ pathname: '/courier-invoice-view', params: { id } });
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <Header paddingTop={50} paddingBottom={16} paddingHorizontal={spacing.xxl} radius={0} gap={spacing.xl}>
          <View style={styles.titleRow}>
            <BackButton onPress={() => goBack('/courier-account')} />
            <View style={styles.flex}>
              <AppText size={fontSize.h2} weight="extrabold" color={colors.textOnPrimary}>
                سجل الأوردرات
              </AppText>
              {items ? (
                <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                  {`وصّلت ${ar(count('past'))} أوردر · صافي ليك ${money(earned)}`}
                </AppText>
              ) : null}
            </View>
          </View>
          <Segmented
            tone="onPrimarySm"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'now', label: `الحالية (${ar(count('now'))})` },
              { value: 'past', label: 'اتسلّمت' },
              { value: 'cancel', label: 'الملغية' },
            ]}
          />
        </Header>
      }
      contentStyle={styles.list}>
      {items == null && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {error ? (
        <View style={styles.empty}>
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error}
          </AppText>
          <Button title="جرّب تاني" textSize={14} onPress={load} style={styles.emptyBtn} />
        </View>
      ) : null}
      {list.map((o) => (
        <OrderCard key={o.id} order={o} onAction={(a) => act(o, a)} />
      ))}
      {items != null && !error && list.length === 0 ? (
        <View style={styles.empty}>
          <AppText size={fontSize.lg} weight="bold" center>
            {EMPTY[tab]}
          </AppText>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  list: { padding: spacing.xxl, gap: spacing.lg },
  empty: { paddingVertical: 48, paddingHorizontal: spacing.xxl, alignItems: 'center', gap: spacing.md },
  emptyBtn: { height: 44, borderRadius: 12, marginTop: spacing.sm },
});
