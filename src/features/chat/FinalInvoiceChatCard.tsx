import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { getFinalInvoice, type FinalInvoice } from '@/api/orders';
import { AppText, Button, Divider, KeyValueRow } from '@/components/ui';
import { invoiceName } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { money } from '@/utils/format';

type Props = {
  orderId: number;
  /** the chat line ("الفاتورة النهائية طلعت: المطلوب 60.00 جنيه · ٣:١٠ م") */
  text: string;
  /** the newest final-invoice line of the chat: shown open */
  latest: boolean;
  /** changes whenever an invoice line arrives → the numbers are read again */
  refreshKey: string;
  /** customer: tap a shop → its invoice */
  onOpenInvoice?: (invoiceId: number) => void;
  /** customer: "ادفع" → the payment choice */
  onPay?: () => void;
};

/**
 * The final invoice INSIDE the chat (customer 13-Chat and courier 27-CChat), in place of the
 * "الفاتورة النهائية طلعت" system line: each shop's total, delivery, points discount, what is due — always the
 * current numbers (GET /orders/{id}/final-invoice). The newest one is open; tap the header to open / close.
 */
export function FinalInvoiceChatCard({ orderId, text, latest, refreshKey, onOpenInvoice, onPay }: Props) {
  // until tapped, open = the newest line only (an older one folds when a newer line arrives)
  const [toggled, setOpen] = useState<boolean | null>(null);
  const open = toggled ?? latest;
  const [final, setFinal] = useState<FinalInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    getFinalInvoice(orderId)
      .then((f) => active && (setFinal(f), setError(null)))
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [open, orderId, refreshKey]);

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${text}، ${open ? 'اقفل' : 'افتح'} الفاتورة النهائية`}
        style={styles.head}>
        <AppText size={13} weight="bold" color={colors.successText} style={styles.flex}>
          {text}
        </AppText>
        <AppText size={12} weight="extrabold" color={colors.primary}>
          {open ? 'اقفل ˄' : 'افتح ˅'}
        </AppText>
      </Pressable>

      {open ? (
        final ? (
          <View style={styles.body}>
            {final.invoices.map((inv) => (
              <Pressable
                key={inv.invoiceId}
                disabled={!onOpenInvoice}
                onPress={() => onOpenInvoice?.(inv.invoiceId)}
                accessibilityRole={onOpenInvoice ? 'button' : undefined}>
                <KeyValueRow label={`${invoiceName(inv, final.invoices.length)}${onOpenInvoice ? ' ‹' : ''}`} value={money(inv.total)} color={colors.textMuted} />
              </Pressable>
            ))}
            <KeyValueRow label="التوصيل" value={money(final.deliveryFee)} color={colors.textMuted} />
            {final.pointsDiscount > 0 ? (
              <KeyValueRow label="خصم النقاط (من التوصيل)" value={`−${money(final.pointsDiscount)}`} color={colors.successText} valueColor={colors.successText} />
            ) : null}
            <Divider />
            <View style={styles.due}>
              <AppText size={fontSize.md} weight="extrabold">
                المطلوب
              </AppText>
              <AppText size={fontSize.xl} weight="extrabold" color={colors.primary}>
                {money(final.total)}
              </AppText>
            </View>
            {!latest ? (
              <AppText size={fontSize.sm} color={colors.textMuted}>
                الفاتورة اتحدّثت بعد كده، والأرقام دي هي الحالية
              </AppText>
            ) : null}
            {onPay ? <Button title="ادفع · اختار كاش أو محفظة" weight="extrabold" textSize={14} onPress={onPay} /> : null}
          </View>
        ) : error ? (
          <AppText size={fontSize.sm} color={colors.dangerText}>
            {error}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    alignSelf: 'center',
    width: '92%',
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.successText,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  body: { gap: spacing.sm },
  due: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
