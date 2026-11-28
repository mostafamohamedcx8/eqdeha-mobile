import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { InfoIcon } from '@/components/icons';
import { AppText, Button, FooterBar, Notice, ScreenContainer, TopBar } from '@/components/ui';
import { InvoiceDetails, pickInvoice } from '@/features/orders/InvoiceDetails';
import { invoiceName, orderLabel } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar } from '@/utils/format';
import { goBack } from '@/utils/nav';

/** 14-Invoice (`?id=<order>&invoice=<invoiceId>`): one shop's invoice, for information only. */
export default function InvoiceScreen() {
  const params = useLocalSearchParams<{ id?: string; invoice?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, invoices, error, loading } = useCustomerOrder(id, { poll: false, withInvoices: true });
  const back = () => goBack({ pathname: '/tracking', params: { id: String(id ?? '') } });
  const { inv, replaced } = pickInvoice(invoices, params.invoice);

  if (!order || !inv) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="الفاتورة" onBack={back} />} contentStyle={styles.body}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <AppText size={fontSize.body} color={error ? colors.dangerText : colors.textMuted} center>
            {error ?? 'الفاتورة دي اتعدّلت أكتر من مرة، شوف آخر نسخة من صفحة الطلب'}
          </AppText>
        )}
      </ScreenContainer>
    );
  }

  // the invoice's number in the order (upload order; a re-upload keeps it) — anything orders have one invoice
  const of = order.type === 'shops' ? order.stops.length : (order.placesCount ?? 1);
  const index = inv.number ?? 1;
  const title = invoiceName(inv, order.placesCount ?? 1);

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title={`فاتورة ${title}`}
          titleSize={19}
          subtitle={of > 1 ? `فاتورة ${ar(index)} من ${ar(of)} · أوردر ${orderLabel(order.orderNumber, order.id)}` : `أوردر ${orderLabel(order.orderNumber, order.id)}`}
          onBack={back}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <View style={styles.actions}>
            <Button title="تمام، رجوع للمتابعة" weight="extrabold" textSize={16} onPress={back} style={[styles.btn, styles.main]} />
            <Button
              variant="secondary"
              title="كلّم المندوب"
              textSize={14}
              onPress={() => router.push({ pathname: '/chat', params: { id: String(order.id) } })}
              style={[styles.btn, styles.side]}
            />
          </View>
        </FooterBar>
      }
      contentStyle={styles.body}>
      <InvoiceDetails inv={inv} replaced={replaced} />

      <Notice icon={<InfoIcon size={20} color={colors.accentIcon} />}>
        <AppText size={fontSize.body2} lineHeight={1.6} color={colors.warningText}>
          الفاتورة دي للعلم، ومش محتاجة موافقة منك، وبتتجمع أوتوماتيك في الفاتورة النهائية. ومن ساعة أول فاتورة مبقاش ينفع تلغي الأوردر. لو في حاجة غلط كلّم المندوب.
        </AppText>
      </Notice>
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
