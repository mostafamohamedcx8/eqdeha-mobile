import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { reportShopPayment, type CustomerOrder, type Invoice } from '@/api/orders';
import { AppText, Button, Card, KeyValueRow, LinkText, PhotoPlaceholder, SectionTitle } from '@/components/ui';
import { minutesLeft, timeText, walletNumberText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { copyText } from '@/utils/phone';
import { pickImage } from '@/utils/pickImage';

/** Re-renders every 30 s so "باقي X دقيقة" stays current between the 5 s order refreshes. */
function useMinuteTick() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const minutesWord = (n: number) => (n <= 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : `${ar(n)} ${n <= 10 ? 'دقايق' : 'دقيقة'}`);

/**
 * 12-Tracking, dashboard shop orders while the SHOP has them (shop_pending / preparing):
 *  - waiting for the shop to accept (it's cancelled by itself if the shop doesn't answer),
 *  - transfer: the shop's invoice + its wallets + optional screenshot + "حوّلت للمحل" (the timer starts once the shop
 *    confirms the money),
 *  - preparing: about when the food is ready; the courier is sent shortly before.
 */
export function ShopFlowCard({ order, invoices, onChange }: { order: CustomerOrder; invoices: Invoice[]; onChange: (o: CustomerOrder) => void }) {
  const now = useMinuteTick();
  const [proof, setProof] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const s = order.shop;
  if (!s || (order.status !== 'shop_pending' && order.status !== 'preparing')) return null;
  const shopName = order.stops[0]?.shopName ?? 'المحل';

  if (order.status === 'shop_pending') {
    const left = minutesLeft(s.shopDeadlineAt, now);
    return (
      <Card padding={spacing.xl} gap={spacing.md}>
        <View style={styles.row}>
          <ActivityIndicator color={colors.primary} />
          <AppText size={fontSize.md} weight="extrabold" style={styles.flex}>
            {`طلبك وصل ${shopName}، مستنيين يوافق`}
          </AppText>
        </View>
        <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
          {`أول ما يوافق هيقولك الأكل هيخلص إمتى. لو مردّش${left > 0 ? ` خلال ${minutesWord(left)}` : ''} الطلب بيتلغي لوحده.`}
        </AppText>
      </Card>
    );
  }

  // preparing
  const total = invoices.reduce((t, i) => t + i.total, 0);
  if (order.paymentMethod === 'transfer' && !s.paidAt) {
    const send = async () => {
      if (sending) return;
      setSending(true);
      try {
        onChange(await reportShopPayment(order.id, proof));
        setProof(null);
      } catch (e) {
        showErrorPopup(errorMessage(e));
      } finally {
        setSending(false);
      }
    };
    const wallets = [
      s.walletVodafoneCash ? { label: 'فودافون كاش', number: s.walletVodafoneCash } : null,
      s.walletInstapay ? { label: 'إنستاباي', number: s.walletInstapay } : null,
    ].filter((w): w is { label: string; number: string } => w != null);
    return (
      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>{`${shopName} وافق · حوّل تمن الأكل`}</SectionTitle>
        <KeyValueRow label="المطلوب تحويله للمحل" value={money(total)} size={fontSize.lg} weight="extrabold" />
        {wallets.length ? (
          wallets.map((w) => (
            <Pressable key={w.label} onPress={() => copyText(w.number)} accessibilityRole="button" style={styles.wallet}>
              <AppText size={fontSize.body2} color={colors.textMuted}>
                {w.label}
              </AppText>
              <AppText size={fontSize.md} weight="extrabold">
                {walletNumberText(w.number)}
              </AppText>
              <AppText size={fontSize.xs} weight="bold" color={colors.primary}>
                انسخ
              </AppText>
            </Pressable>
          ))
        ) : (
          <AppText size={fontSize.body2} color={colors.dangerText}>
            المحل لسه مسجّلش رقم محفظة. كلّم الدعم أو استنى المحل يتواصل معاك.
          </AppText>
        )}
        <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
          {`المحل هيبدأ يحضّر أول ما يتأكد إن الفلوس وصلت (${ar(s.prepMinutes ?? 0)} دقيقة تحضير). المندوب هياخد منك التوصيل بس.`}
        </AppText>
        {s.paymentReportedAt ? (
          <AppText size={fontSize.body} weight="bold" color={colors.successText}>
            {`✓ بلّغت المحل إنك حوّلت · ${timeText(s.paymentReportedAt)} · مستنيين يتأكد`}
          </AppText>
        ) : (
          <>
            {proof ? <PhotoPlaceholder uri={proof} height={160} /> : null}
            <LinkText weight="bold" size={fontSize.body2} onPress={async () => setProof((await pickImage({ source: 'both' })) ?? proof)}>
              {proof ? 'غيّر صورة التحويل' : 'ضيف صورة التحويل (اختياري)'}
            </LinkText>
            <Button title="حوّلت للمحل" weight="extrabold" onPress={send} loading={sending} />
          </>
        )}
      </Card>
    );
  }

  const left = minutesLeft(s.readyAt, now);
  return (
    <Card padding={spacing.xl} gap={spacing.md}>
      <SectionTitle>{`${shopName} بيحضّر طلبك`}</SectionTitle>
      <View style={styles.ready}>
        <AppText size={fontSize.display} weight="extrabold" color={colors.warningText}>
          {left > 0 ? minutesWord(left) : 'قرّب يجهز'}
        </AppText>
        <AppText size={fontSize.body2} color={colors.warningText}>
          {s.readyAt ? `جاهز حوالي ${timeText(s.readyAt)}` : ''}
        </AppText>
      </View>
      <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
        المندوب بيتبعتله الطلب قبل ما الأكل يجهز بشوية، عشان يوصلك سخن من غير ما يستنى في المحل.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  wallet: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.input,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ready: { alignItems: 'center', gap: spacing.xs, padding: spacing.lg, borderRadius: radii.input, backgroundColor: colors.warningBg },
});
