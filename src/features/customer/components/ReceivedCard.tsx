import { useState } from 'react';

import { errorMessage } from '@/api/client';
import { confirmReceived, type CustomerOrder } from '@/api/orders';
import { AppText, Button, Card } from '@/components/ui';
import { colors, fontSize, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';

/**
 * End of every order (cash and transfer): after the courier marks it "delivered and collected", the customer
 * confirms "استلمت الأوردر" (POST /orders/{id}/received → status closed). Shown on 16-Delivered and 15-FinalInvoice.
 */
export function ReceivedCard({ order, onChange }: { order: CustomerOrder; onChange: (o: CustomerOrder) => void }) {
  const [sending, setSending] = useState(false);

  if (order.status === 'closed') {
    return (
      <AppText size={fontSize.body2} weight="bold" color={colors.successText} center>
        ✓ أكّدت إنك استلمت الأوردر
      </AppText>
    );
  }
  if (order.status !== 'delivered') return null;

  const confirm = async () => {
    setSending(true);
    try {
      onChange(await confirmReceived(order.id));
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <AppText size={fontSize.lg} weight="bold">
        الطلب وصلك؟
      </AppText>
      <AppText size={fontSize.body2} color={colors.textMuted}>
        المندوب سجّل إنه سلّمك الطلب واستلم الفلوس. أكّد إنك استلمته عشان نقفل الأوردر.
      </AppText>
      <Button title="استلمت الأوردر" variant="success" weight="extrabold" onPress={confirm} loading={sending} />
    </Card>
  );
}
