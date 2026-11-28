import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, Button, FooterBar, ScreenContainer, TopBar } from '@/components/ui';
import { idParam, useCourierOrder } from '@/features/courier/useCourierOrder';
import { InvoiceDetails, pickInvoice } from '@/features/orders/InvoiceDetails';
import { orderLabel, placeName } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar } from '@/utils/format';
import { goBack } from '@/utils/nav';

/**
 * Courier: one uploaded invoice (`?id=<order>&invoice=<invoiceId>`), opened from an invoice line in the order chat or
 * a shop in the in-chat final invoice — the same view the customer has (photo, paper receipt, items, total).
 * Before pickup the courier can re-upload it (→ 28-CInvoice for that stop).
 */
export default function CourierInvoiceViewScreen() {
  const params = useLocalSearchParams<{ id?: string; invoice?: string }>();
  const id = idParam(params.id);
  const { order, invoices, error, loading } = useCourierOrder(id, { poll: false });
  const back = () => goBack({ pathname: '/courier-chat', params: { id: String(id ?? '') } });
  const { inv, replaced } = pickInvoice(invoices, params.invoice);

  if (!order || !inv) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="الفاتورة" onBack={back} paddingTop={48} />} contentStyle={styles.body}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <AppText size={fontSize.body} color={error ? colors.dangerText : colors.textMuted} center>
            {error ?? 'الفاتورة دي اتعدّلت أكتر من مرة، شوف آخر نسخة من الفاتورة النهائية في الشات'}
          </AppText>
        )}
      </ScreenContainer>
    );
  }

  const of = order.type === 'shops' ? order.stops.length : (order.placesCount ?? 1);
  const title = inv.shopName ?? order.stops.find((s) => s.id === inv.stopId)?.shopName ?? placeName(inv.placeNo, order.placesCount ?? 1);
  // re-upload: same rule as the server — while buying, before pickup
  const editable = order.status === 'to_shop' || order.status === 'buying';

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title={`فاتورة ${title}`}
          titleSize={19}
          subtitle={of > 1 ? `فاتورة ${ar(inv.number ?? 1)} من ${ar(of)} · أوردر ${orderLabel(order.orderNumber, order.id)}` : `أوردر ${orderLabel(order.orderNumber, order.id)}`}
          onBack={back}
          paddingTop={48}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={26}>
          <View style={styles.actions}>
            <Button title="رجوع للشات" weight="extrabold" textSize={16} onPress={back} style={[styles.btn, styles.main]} />
            {editable ? (
              <Button
                variant="secondary"
                title="عدّلها"
                textSize={14}
                onPress={() =>
                  router.push({ pathname: '/courier-invoice', params: { id: String(order.id), ...(inv.stopId != null ? { stop: String(inv.stopId) } : {}), ...(inv.placeNo != null ? { place: String(inv.placeNo) } : {}) } })
                }
                style={[styles.btn, styles.side]}
              />
            ) : null}
          </View>
        </FooterBar>
      }
      contentStyle={styles.body}>
      <InvoiceDetails inv={inv} replaced={replaced} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.xxl, gap: spacing.lg },
  actions: { flexDirection: 'row', gap: spacing.md },
  btn: { height: 54, borderRadius: radii.input, paddingHorizontal: spacing.md },
  main: { flex: 2 },
  side: { flex: 1 },
});
