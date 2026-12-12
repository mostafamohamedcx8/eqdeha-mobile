import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { fileUrl } from '@/api/config';
import { getFinalInvoice, payCash, reportPayment, stopActive, type FinalInvoice, type PaymentMethod } from '@/api/orders';
import {
  AppText,
  Button,
  Card,
  DashedDivider,
  FooterBar,
  InvoiceItemRow,
  KeyValueRow,
  LinkText,
  Notice,
  PhotoPlaceholder,
  RadioCard,
  ScreenContainer,
  SectionTitle,
  StatusPill,
  TopBar,
} from '@/components/ui';
import { courierView, dateText, invoiceName, isDone, orderLabel, shopsWord, timeText, walletNumberText } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';
import { showErrorPopup } from '@/utils/alert';
import { goBack } from '@/utils/nav';
import { copyText } from '@/utils/phone';
import { pickImage } from '@/utils/pickImage';

import { InvoicePhotos } from '@/features/orders/InvoiceDetails';

import { ReceivedCard } from '../components/ReceivedCard';

/** Final invoice shows short item names (no notes in brackets). */
const shortName = (name: string) => name.replace(/\s*\(.*\)\s*/, '');

/**
 * 15-FinalInvoice (`?id=`): every shop invoice + delivery = what the customer pays the courier
 * (GET /orders/{id}/final-invoice, items from /invoices).
 * Paying (while a courier works on the order):
 * - كاش → "هدفع كاش عند الاستلام" (POST /pay-cash: the order becomes cash, the courier is told);
 * - محفظة → nothing until the final invoice is out (the last shop's invoice); then the courier's wallet, an OPTIONAL
 *   transfer screenshot and "تم الدفع" (POST /payment-proof — the order becomes transfer, the courier is told).
 */
export default function FinalInvoiceScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, invoices, error, setOrder } = useCustomerOrder(id, { withInvoices: true });
  const [final, setFinal] = useState<FinalInvoice | null>(null);
  const [finalError, setFinalError] = useState<string | null>(null);
  const [pay, setPay] = useState<PaymentMethod | null>(null);
  /** transfer screenshot picked but not sent yet */
  const [proof, setProof] = useState<string | null>(null);
  const [busy, setBusy] = useState<'cash' | 'paid' | null>(null);
  const back = () => goBack({ pathname: '/tracking', params: { id: String(id ?? '') } });
  const invoiceKey = invoices.map((i) => `${i.id}:${i.total}`).join(',');

  useEffect(() => {
    if (id == null) return;
    let active = true;
    getFinalInvoice(id)
      .then((f) => active && (setFinal(f), setFinalError(null)))
      .catch((e) => active && setFinalError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [id, invoiceKey, order?.status]);

  if (!order || !final) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="الفاتورة النهائية" onBack={back} />} contentStyle={styles.body}>
        {error || finalError ? (
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error ?? finalError}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    );
  }

  const reported = !!order.paymentReportedAt; // "تم الدفع" already sent
  const cashChosen = order.paymentMethod === 'cash' && !!order.cashConfirmedAt;
  const method = reported ? 'transfer' : (pay ?? order.paidWith ?? order.paymentMethod);
  const transfer = method === 'transfer';
  const ready = final.complete; // the last shop's invoice is in
  const c = order.courier ? courierView(order.courier) : null;
  const done = isDone(order.status);
  const n = order.type === 'shops' ? order.stops.filter(stopActive).length : 1;
  const due = final.total;
  /** items a restaurant got by transfer (not collected by the courier) */
  const paidToShop = final.invoices.filter((i) => i.paidToShop).reduce((t, i) => t + i.total, 0);

  const methods: { id: PaymentMethod; title: string; sub: string }[] = [
    { id: 'cash', title: 'كاش للمندوب', sub: 'تدفع الفاتورة كلها وقت الاستلام' },
    { id: 'transfer', title: 'تحويل لمحفظة المندوب', sub: c ? `فودافون كاش أو إنستاباي على رقم ${c.firstName}` : 'على محفظة المندوب' },
  ];

  const footerAction = () => {
    if (done && !order.ratedAt) router.push({ pathname: '/delivered', params: { id: String(order.id) } });
    else back();
  };

  const chooseCash = async () => {
    if (busy) return;
    setBusy('cash');
    try {
      setOrder(await payCash(order.id));
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const pickProof = async () => {
    const uri = await pickImage({ source: 'both' }); // a screenshot from the gallery, or a photo
    if (uri) setProof(uri);
  };

  const paid = async () => {
    if (busy) return;
    setBusy('paid');
    try {
      setOrder(await reportPayment(order.id, proof));
      setProof(null);
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title="الفاتورة النهائية"
          subtitle={`أوردر ${orderLabel(order.orderNumber, order.id)} · ${dateText(order.createdAt)}`}
          onBack={back}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button
            title={done ? (order.ratedAt ? 'رجوع' : 'قيّم المندوب') : 'رجوع للمتابعة'}
            weight="extrabold"
            onPress={footerAction}
          />
        </FooterBar>
      }
      contentStyle={styles.body}>
      <ReceivedCard order={order} onChange={setOrder} />
      {/* one card per shop invoice, like the courier sees it: photo (tap → big), items, shop total */}
      {invoices.map((inv, i) => {
        const stop = order.stops.find((s) => s.id === inv.stopId);
        return (
          <Card key={inv.id} padding={spacing.xl} gap={spacing.md}>
            <View style={styles.shopHead}>
              <AppText size={fontSize.md} weight="extrabold" color={colors.primary}>
                {inv.shopName ? `${ar(stop?.seq ?? i + 1)}. ${inv.shopName}` : invoiceName(inv, order.placesCount ?? 1)}
              </AppText>
              <StatusPill label="اتشترت" compact size={11} />
            </View>
            <InvoicePhotos inv={inv} showMissing={false} />
            {inv.items.map((it, k) => (
              <InvoiceItemRow key={`${k}-${it.name}`} name={shortName(it.name)} price={it.price} muted />
            ))}
            <DashedDivider style={styles.dashed} />
            <KeyValueRow label={inv.shopName ? 'إجمالي المحل' : 'الإجمالي'} value={money(inv.total)} weight="bold" />
          </Card>
        );
      })}

      <Card padding={spacing.xxl} gap={spacing.md}>
        {!final.complete ? (
          <AppText size={fontSize.sm} color={colors.textMuted}>
            {`لسه ${final.invoices.length ? 'في فواتير جاية' : 'مفيش فواتير'} — الإجمالي بيتحدّث أول ما المندوب يشتري.`}
          </AppText>
        ) : null}
        {!final.itemsPaidToShop && paidToShop > 0 ? (
          // a restaurant paid by transfer + a shop the courier bought from
          <>
            <KeyValueRow label="تمن أكل المطعم (اتدفع للمطعم بالتحويل)" value={`✓ ${money(paidToShop)}`} color={colors.successText} />
            <KeyValueRow label="تمن الحاجات" value={money(final.itemsTotal - paidToShop)} color={colors.textMuted} />
          </>
        ) : (
          <KeyValueRow
            label={final.itemsPaidToShop ? "تمن الأكل (اتدفع للمحل بالتحويل)" : "تمن الحاجات"}
            value={final.itemsPaidToShop ? `✓ ${money(final.itemsTotal)}` : money(final.itemsTotal)}
            color={final.itemsPaidToShop ? colors.successText : colors.textMuted}
          />
        )}
        <KeyValueRow label={order.type === 'shops' ? `التوصيل (${shopsWord(n)})` : 'التوصيل'} value={money(final.deliveryFee)} color={colors.textMuted} />
        {final.pointsDiscount > 0 ? (
          <KeyValueRow label="خصم النقاط (من التوصيل)" value={`−${money(final.pointsDiscount)}`} color={colors.successText} valueColor={colors.successText} />
        ) : null}
        <View style={styles.due}>
          <AppText size={fontSize.lg} weight="extrabold">
            {done ? 'اتدفع' : 'المطلوب'}
          </AppText>
          <AppText size={fontSize.h1} weight="extrabold" color={colors.primary}>
            {money(due)}
          </AppText>
        </View>
      </Card>

      {done || !order.courier ? null : (
        <Card padding={spacing.xl} gap={spacing.ml}>
          <SectionTitle>هتدفع إزاي؟</SectionTitle>
          {methods
            .filter((m) => !reported || m.id === 'transfer') // after "تم الدفع" it stays a transfer
            .map((m) => (
              <RadioCard key={m.id} title={m.title} subtitle={m.sub} selected={method === m.id} onPress={() => setPay(m.id)} />
            ))}

          {!transfer ? (
            cashChosen ? (
              <Notice tone="success">{`✓ اخترت تدفع كاش عند الاستلام، جهّز ${money(due)} للمندوب`}</Notice>
            ) : (
              <Button title="هدفع كاش عند الاستلام" weight="extrabold" onPress={chooseCash} loading={busy === 'cash'} />
            )
          ) : null}

          {transfer && !ready && !reported ? (
            <Notice tone="neutral">المندوب لسه بيشتري. أول ما فاتورة آخر محل تطلع هتقدر تحوّل على محفظته وتبلّغه من هنا</Notice>
          ) : null}

          {transfer && reported ? (
            <View style={styles.transfer}>
              <AppText size={fontSize.body} weight="bold" color={colors.successText}>
                {`✓ بلّغت المندوب إنك دفعت · ${timeText(order.paymentReportedAt!)}`}
              </AppText>
              {order.paymentProofUrl ? <PhotoPlaceholder uri={fileUrl(order.paymentProofUrl)} height={160} /> : null}
              {proof ? <PhotoPlaceholder uri={proof} height={160} /> : null}
              {proof ? (
                <Button title="ابعت الصورة" weight="extrabold" onPress={paid} loading={busy === 'paid'} />
              ) : (
                <Button variant="secondary" title={order.paymentProofUrl ? 'غيّر صورة التحويل' : 'ضيف صورة التحويل'} onPress={pickProof} />
              )}
            </View>
          ) : null}

          {transfer && ready && !reported && c?.wallet ? (
            <View style={styles.transfer}>
              <AppText size={fontSize.body2} lineHeight={1.6}>
                {'حوّل '}
                <AppText size={fontSize.body2} weight="bold">
                  {money(due)}
                </AppText>
                {` للمندوب ${c.firstName} على محفظته:`}
              </AppText>
              <View style={styles.wallet}>
                <View style={[styles.walletBadge, c.wallet.type === 'instapay' && styles.walletBadgeIp]}>
                  <AppText size={fontSize.body2} weight="extrabold" color={c.wallet.type === 'instapay' ? colors.primary : colors.dangerText}>
                    {c.wallet.type === 'instapay' ? 'IP' : 'VC'}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText size={fontSize.sm} color={colors.textMuted}>
                    {`${c.wallet.label} · ${c.name}`}
                  </AppText>
                  <AppText size={fontSize.lg} weight="extrabold" style={styles.ltr}>
                    {walletNumberText(c.wallet.number)}
                  </AppText>
                </View>
                <Button
                  variant="secondary"
                  title="نسخ"
                  textSize={12}
                  textColor={colors.primary}
                  onPress={() => copyText(c.wallet!.number, 'رقم المحفظة')}
                  style={styles.copy}
                />
              </View>
              {proof ? (
                <>
                  <PhotoPlaceholder uri={proof} height={160} />
                  <LinkText weight="bold" size={fontSize.body2} style={styles.start} onPress={pickProof}>
                    غيّر الصورة
                  </LinkText>
                </>
              ) : (
                <Button variant="secondary" title="ارفع صورة التحويل (اختياري)" onPress={pickProof} />
              )}
              <Button title="تم الدفع" weight="extrabold" onPress={paid} loading={busy === 'paid'} />
              <AppText size={fontSize.sm} color={colors.textMuted}>
                الفلوس بتروح للمندوب مباشرة، والتطبيق مالوش دعوة بيها. الصورة بتساعد المندوب يتأكد أسرع.
              </AppText>
            </View>
          ) : null}
        </Card>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  body: { padding: spacing.xxl, gap: spacing.lg },
  shopHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dashed: { marginVertical: spacing.sm },
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.background,
    borderRadius: radii.md,
  },
  transfer: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.background, borderRadius: radii.input },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml, paddingVertical: spacing.ml, paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderRadius: radii.md },
  walletBadge: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.dangerBg, alignItems: 'center', justifyContent: 'center' },
  walletBadgeIp: { backgroundColor: colors.primaryTint },
  ltr: { writingDirection: 'ltr' },
  copy: { height: 34, borderRadius: 10, paddingHorizontal: spacing.lg },
});
