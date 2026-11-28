import { router } from 'expo-router';

import type { CustomerOrder, Invoice } from '@/api/orders';
import { AppText, Button, Card, SectionTitle } from '@/components/ui';
import { timeText } from '@/features/orders/orderView';
import { colors, fontSize, spacing } from '@/theme';

/**
 * 12-Tracking payment card (while a courier works on the order). Paying itself happens on the final invoice
 * (FinalInvoiceScreen): cash → "هدفع كاش عند الاستلام"; wallet → only once the final invoice is out (every shop
 * invoiced), then an optional screenshot + "تم الدفع". This card only says where things stand and links there.
 */
export function PaymentProofCard({ order, invoices }: { order: CustomerOrder; invoices: Invoice[] }) {
  const ready = order.type === 'shops' ? order.stops.every((s) => invoices.some((i) => i.stopId === s.id)) : invoices.length > 0;
  const open = () => router.push({ pathname: '/final-invoice', params: { id: String(order.id) } });

  if (order.paymentReportedAt) {
    return (
      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>الدفع</SectionTitle>
        <AppText size={fontSize.body} weight="bold" color={colors.successText}>
          {`✓ بلّغت المندوب إنك دفعت على محفظته · ${timeText(order.paymentReportedAt)}`}
        </AppText>
      </Card>
    );
  }
  if (order.paymentMethod === 'cash' && order.cashConfirmedAt) {
    return (
      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>الدفع</SectionTitle>
        <AppText size={fontSize.body} weight="bold" color={colors.successText}>
          ✓ هتدفع كاش عند الاستلام
        </AppText>
      </Card>
    );
  }
  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <SectionTitle>الدفع</SectionTitle>
      <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
        {ready
          ? 'الفاتورة النهائية طلعت. افتحها واختار هتدفع كاش عند الاستلام ولا على محفظة المندوب'
          : 'كاش أو على محفظة المندوب. الدفع على المحفظة بيتفتح أول ما فاتورة آخر محل تطلع'}
      </AppText>
      <Button title={ready ? 'ادفع دلوقتي' : 'اختار طريقة الدفع'} weight="extrabold" onPress={open} />
    </Card>
  );
}
