import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { deliverOrder, getOrderFinalInvoice } from '@/api/courier';
import type { FinalInvoice, PaymentMethod } from '@/api/orders';
import { fileUrl } from '@/api/config';
import {
  AppText,
  Button,
  Card,
  Checkbox,
  FieldError,
  FooterBar,
  KeyValueRow,
  Notice,
  OptionButton,
  PhotoPlaceholder,
  ScreenContainer,
  SectionTitle,
  TopBar,
} from '@/components/ui';
import { positionText } from '@/features/courier/debt';
import { idParam, useCourierOrder } from '@/features/courier/useCourierOrder';
import { invoiceName, orderLabel, timeText, WALLET_LABEL, walletNumberText } from '@/features/orders/orderView';
import { useCourier } from '@/store/courier';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup, showInfo } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { quietLocation } from '@/utils/location';
import { goBack, resetTo } from '@/utils/nav';

/** "٢٥٪" — the order's commission rate as sent by the backend (frozen when it was accepted; e.g. 25.00). */
const pct = (v: number) => `${ar(Number(v.toFixed(2)))}٪`;

/**
 * 29-CDeliver (`?id=`): final invoice, how the customer paid, then "سلّمت واستلمت الفلوس" → POST /deliver.
 * Transfer: the customer's screenshot is shown when they sent one, but it's optional — my "وصلني على محفظتي"
 * confirmation is enough. My position is attached only if the phone already knows it — never required.
 */
export default function CourierDeliverScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = idParam(params.id);
  const { order, error } = useCourierOrder(id); // re-read: the customer's payment screenshot can arrive any time
  const me = useCourier((s) => s.me);
  const debt = useCourier((s) => s.debt);
  const applyDebt = useCourier((s) => s.applyDebt);
  const [final, setFinal] = useState<FinalInvoice | null>(null);
  const [pay, setPay] = useState<PaymentMethod | null>(null);
  const [got, setGot] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (id == null) return;
    getOrderFinalInvoice(id)
      .then(setFinal)
      .catch((e) => showErrorPopup(errorMessage(e)));
  }, [id]);

  if (id == null || !order || !final) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="سلّم وحصّل" onBack={() => goBack('/courier-home')} paddingTop={48} />} contentStyle={styles.body}>
        {error ? (
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    );
  }

  const method = pay ?? order.paymentMethod;
  const due = final.total;
  const share = Math.round((order.deliveryFee - order.commissionAmount) * 100) / 100;
  const firstName = order.customer.name.split(' ')[0] ?? '';

  const done = async () => {
    setSubmitted(true);
    if (!got || sending) return;
    setSending(true);
    try {
      const at = await quietLocation();
      const r = await deliverOrder(order.id, { paymentMethod: method, paymentReceived: true, ...(at ?? {}) });
      applyDebt(r.debt, r.debtStatus);
      const parts = [
        `عمولة التطبيق ${money(r.commissionAmount)} اتخصمت من رصيدك، فبقى رصيدك ${positionText(r.debt)}.`,
        r.pointsEarned > 0 ? `وكسبت ${ar(r.pointsEarned)} نقطة.` : '',
        r.debtStatus !== 'ok' ? 'وصلت لحد العمولة، سدّد عشان تقدر تاخد أوردرات جديدة.' : '',
      ];
      showInfo('تم التسليم', parts.filter(Boolean).join(' '));
      resetTo('/courier-home');
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title="سلّم وحصّل"
          titleSize={19}
          subtitle={`أوردر ${orderLabel(order.orderNumber, order.id)} · ${firstName} · ${order.dropoff.address}`}
          onBack={() => goBack({ pathname: '/courier-chat', params: { id: String(order.id) } })}
          paddingTop={48}
          paddingBottom={14}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={26}>
          <Button
            variant="success"
            title={method === 'transfer' ? 'سلّمت والتحويل وصلني' : 'سلّمت واستلمت الفلوس'}
            weight="extrabold"
            onPress={done}
            loading={sending}
          />
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>الفاتورة النهائية</SectionTitle>
        {final.invoices.map((inv) => (
          <KeyValueRow
            key={inv.invoiceId}
            label={(inv.paidToShop ?? final.itemsPaidToShop) ? `${invoiceName(inv, final.invoices.length)} (العميل دفعه للمحل)` : invoiceName(inv, final.invoices.length)}
            value={(inv.paidToShop ?? final.itemsPaidToShop) ? `✓ ${money(inv.total)}` : money(inv.total)}
            color={(inv.paidToShop ?? final.itemsPaidToShop) ? colors.successText : colors.textMuted}
          />
        ))}
        <KeyValueRow label="التوصيل" value={money(final.deliveryFee)} color={colors.textMuted} />
        {final.pointsDiscount > 0 ? (
          <KeyValueRow label="خصم نقاط العميل" value={`−${money(final.pointsDiscount)}`} color={colors.successText} valueColor={colors.successText} />
        ) : null}
        <View style={styles.due}>
          <AppText size={fontSize.md} weight="extrabold">
            تحصّل من العميل
          </AppText>
          <AppText size={fontSize.h1} weight="extrabold" color={colors.primary}>
            {money(due)}
          </AppText>
        </View>
      </Card>

      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>العميل دفع إزاي؟</SectionTitle>
        <View style={styles.grid}>
          <OptionButton size="sm" label="كاش في إيدي" selected={method === 'cash'} onPress={() => setPay('cash')} style={styles.opt} />
          <OptionButton size="sm" label="حوّل على محفظتي" selected={method === 'transfer'} onPress={() => setPay('transfer')} style={styles.opt} />
        </View>
        <View style={styles.gotBox}>
          <Checkbox checked={got} onChange={setGot} tone="success" hasError={submitted && !got}>
            {method === 'cash' ? (
              <AppText size={fontSize.body} weight="semibold">{`استلمت ${money(due)} كاش من العميل`}</AppText>
            ) : (
              <View>
                <AppText size={fontSize.body} weight="semibold">{`وصلني ${money(due)} على محفظتي`}</AppText>
                {me?.walletType && me.walletNumber ? (
                  <AppText size={fontSize.sm} color={colors.textMuted}>
                    {`${WALLET_LABEL[me.walletType]} · ${walletNumberText(me.walletNumber)}`}
                  </AppText>
                ) : null}
              </View>
            )}
          </Checkbox>
        </View>
        {method === 'transfer' ? (
          order.paymentReportedAt ? (
            <View style={styles.proof}>
              <AppText size={fontSize.body2} weight="bold" color={colors.successText}>
                {order.paymentProofUrl
                  ? `✓ العميل رفع صورة التحويل · ${timeText(order.paymentReportedAt)}`
                  : `العميل بلّغ إنه دفع · ${timeText(order.paymentReportedAt)} (من غير صورة تحويل)`}
              </AppText>
              {order.paymentProofUrl ? <PhotoPlaceholder uri={fileUrl(order.paymentProofUrl)} height={180} /> : null}
              <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
                اتأكد إن التحويل وصل محفظتك فعلاً قبل ما تسلّم.
              </AppText>
            </View>
          ) : (
            <Notice tone="neutral">
              العميل لسه مارفعش صورة التحويل. لو الفلوس وصلت محفظتك فعلاً، أكّد تحت وسلّم عادي
            </Notice>
          )
        ) : null}
        {submitted && !got ? <FieldError message="أكّد إنك استلمت الفلوس الأول" /> : null}
      </Card>

      <View style={styles.earn}>
        <KeyValueRow label="ليك من التوصيل" value={`+${money(share)}`} valueWeight="extrabold" valueColor={colors.successText} />
        <KeyValueRow
          label={`عمولة التطبيق (${pct(order.commissionRate)} من ${ar(order.deliveryFee)})`}
          value={`−${money(order.commissionAmount)}`}
          valueWeight="extrabold"
          valueColor={colors.dangerText}
        />
        {final.pointsDiscount > 0 ? (
          <KeyValueRow
            label="خصم نقاط العميل (التطبيق بيرجعهولك)"
            value={`+${money(final.pointsDiscount)}`}
            valueWeight="extrabold"
            valueColor={colors.successText}
          />
        ) : null}
        <AppText size={fontSize.sm} color={colors.primary} style={styles.earnNote}>
          {`حسابك مع التطبيق: من ${positionText(debt)} لـ ${positionText(debt + order.commissionAmount - final.pointsDiscount)}`}
        </AppText>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  grid: { flexDirection: 'row', gap: spacing.md },
  opt: { height: 48 },
  proof: { gap: spacing.sm },
  gotBox: { paddingVertical: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.background },
  earn: { gap: spacing.xs, paddingVertical: spacing.lg, paddingHorizontal: spacing.xl, borderRadius: radii.button, backgroundColor: colors.primaryTint },
  earnNote: { marginTop: 2 },
});
