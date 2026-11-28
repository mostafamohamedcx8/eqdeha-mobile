import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { getShop } from '@/api/catalog';
import { ApiError, errorMessage } from '@/api/client';
import { getMyOrders } from '@/api/orders';
import { OrderCard } from '@/components/OrderCard';
import { AppText, Button, Header, ScreenContainer, Segmented } from '@/components/ui';
import { historyItem, type HistoryAction, type HistoryItem, type HistoryTab } from '@/features/orders/orderView';
import { useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar } from '@/utils/format';

/** One page is enough for the list for now (newest first); paging comes when customers have long histories. */
const PAGE_SIZE = 100;

/** 20-Orders (tab: طلباتي): current / past / cancelled, from GET /orders/my (reloaded each time the tab opens). */
export default function OrdersScreen() {
  const [tab, setTab] = useState<HistoryTab>('now');
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = useOrderDraft();

  const load = useCallback(async () => {
    try {
      const [all, unrated] = await Promise.all([
        getMyOrders({ size: PAGE_SIZE }),
        getMyOrders({ unrated: true, size: PAGE_SIZE }),
      ]);
      const rateable = new Set(unrated.items.map((o) => o.id));
      setItems(all.items.map((o) => historyItem(o, rateable.has(o.id))));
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
  const nowCount = items?.filter((o) => o.tab === 'now').length ?? 0;

  const act = (order: HistoryItem, a: HistoryAction) => {
    const id = String(order.id);
    switch (a.kind) {
      case 'tracking':
        return router.push({ pathname: '/tracking', params: { id } });
      case 'offers':
        return router.push({ pathname: '/offers', params: { id } });
      case 'chat':
        return router.push({ pathname: '/chat', params: { id } });
      case 'final':
        return router.push({ pathname: '/final-invoice', params: { id } });
      case 'rate':
        return router.push({ pathname: '/delivered', params: { id } });
      case 'reorder':
        if (order.type === 'anywhere') return router.push('/anywhere-order');
        if (order.type === 'anything') return router.push({ pathname: '/any-order', params: { scope: 'inside' } });
        return reorder(order.shopIds);
    }
  };

  /** "اطلب تاني": same shops in a new shop order (current data from the backend; deleted/hidden shops are skipped). */
  const reorder = async (shopIds: number[]) => {
    const results = await Promise.allSettled(shopIds.map((id) => getShop(id)));
    const shops = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (shops.length === 0) {
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      showErrorPopup(
        failed?.reason instanceof ApiError && failed.reason.code === 'SHOP_NOT_FOUND'
          ? 'المحلات دي مبقتش موجودة، اختار محل تاني'
          : errorMessage(failed?.reason),
      );
      return;
    }
    draft.reset();
    shops.forEach((s) => draft.addShop(s));
    router.push('/shop-order');
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <Header paddingTop={50} paddingBottom={16} paddingHorizontal={spacing.xxl} radius={0} gap={spacing.xl}>
          <AppText size={fontSize.h2} weight="extrabold" color={colors.textOnPrimary}>
            طلباتي
          </AppText>
          <Segmented
            tone="onPrimarySm"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'now', label: `الحالية (${ar(nowCount)})` },
              { value: 'past', label: 'السابقة' },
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
            مفيش طلبات هنا
          </AppText>
          <Button title="اطلب حاجة" textSize={14} onPress={() => router.navigate('/home')} style={styles.emptyBtn} />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.xxl, gap: spacing.lg },
  empty: { paddingVertical: 48, paddingHorizontal: spacing.xxl, alignItems: 'center', gap: spacing.md },
  emptyBtn: { height: 44, borderRadius: 12, marginTop: spacing.sm },
});
