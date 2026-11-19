import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { getFinalInvoice, type FinalInvoice, type PaymentMethod } from '@/api/orders';
import {
  AppText,
  Button,
  Card,
  DashedDivider,
  FooterBar,
  InvoiceItemRow,
  KeyValueRow,
  LinkText,
  RadioCard,
  ScreenContainer,
  SectionTitle,
  StatusPill,
  TopBar,
} from '@/components/ui';
import { courierView, dateText, isDone, orderLabel, shopsWord, walletNumberText } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';
import { copyText } from '@/utils/phone';

/** Final invoice shows short item names (no notes in brackets). */
const shortName = (name: string) => name.replace(/\s*\(.*\)\s*/, '');

/**
 * 15-FinalInvoice (`?id=`): every shop invoice + delivery = what the customer pays the courier
 * (GET /orders/{id}/final-invoice, items from /invoices). The payment choice here is only a reminder of how to pay.
 */
export default function FinalInvoiceScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, invoices, error } = useCustomerOrder(id, { withInvoices: true });
  const [final, setFinal] = useState<FinalInvoice | null>(null);
  const [finalError, setFinalError] = useState<string | null>(null);
  const [pay, setPay] = useState<PaymentMethod | null>(null);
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

  const method = pay ?? order.paidWith ?? order.paymentMethod;
  const transfer = method === 'transfer';
  const c = order.courier ? courierView(order.courier) : null;
  const done = isDone(order.status);
  const n = order.type === 'shops' ? order.stops.length : 1;
  const due = final.total;

  const methods: { id: PaymentMethod; title: string; sub: string }[] = [
    { id: 'cash', title: 'كاش للمندوب', sub: 'تدفع الفاتورة كلها وقت الاستلام' },
    { id: 'transfer', title: 'تحويل لمحفظة المندوب', sub: c ? `فودافون كاش أو إنستاباي على رقم ${c.firstName}` : 'على محفظة المندوب' },
  ];

  const footerAction = () => {
    if (done && !order.ratedAt) router.push({ pathname: '/delivered', params: { id: String(order.id) } });
    else back();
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
            title={done ? (order.ratedAt ? 'رجوع' : 'قيّم المندوب') : transfer ? 'حوّلت للمندوب' : 'تمام، هدفع كاش عند الاستلام'}
            weight="extrabold"
            onPress={footerAction}
          />
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.xxl} gap={spacing.md}>
        {invoices.map((inv, i) => {
          const stop = order.stops.find((s) => s.id === inv.stopId);
          return (
            <Fragment key={inv.id}>
              <View style={styles.shopHead}>
                <AppText size={fontSize.md} weight="extrabold" color={colors.primary}>
                  {inv.shopName ? `${ar(stop?.seq ?? i + 1)}. ${inv.shopName}` : 'طلبك'}
                </AppText>
                <StatusPill label="اتشترت" compact size={11} />
              </View>
              {inv.items.map((it, k) => (
                <InvoiceItemRow key={`${k}-${it.name}`} name={shortName(it.name)} price={it.price} muted />
              ))}
              <KeyValueRow label={inv.shopName ? 'إجمالي المحل' : 'الإجمالي'} value={money(inv.total)} weight="bold" />
              <DashedDivider style={styles.dashed} />
            </Fragment>
          );
        })}
        {!final.complete ? (
          <AppText size={fontSize.sm} color={colors.textMuted}>
            {`لسه ${final.invoices.length ? 'في فواتير جاية' : 'مفيش فواتير'} — الإجمالي بيتحدّث أول ما المندوب يشتري.`}
          </AppText>
        ) : null}
        <KeyValueRow label="تمن الحاجات" value={money(final.itemsTotal)} color={colors.textMuted} />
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

      {done ? null : (
        <Card padding={spacing.xl} gap={spacing.ml}>
          <SectionTitle>هتدفع إزاي؟</SectionTitle>
          {methods.map((m) => (
            <RadioCard key={m.id} title={m.title} subtitle={m.sub} selected={method === m.id} onPress={() => setPay(m.id)} />
          ))}
          {transfer && c?.wallet ? (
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
              <LinkText
                weight="bold"
                size={fontSize.body2}
                style={styles.start}
                onPress={() => router.push({ pathname: '/chat', params: { id: String(order.id) } })}>
                ابعتله سكرين التحويل في الشات
              </LinkText>
              <AppText size={fontSize.sm} color={colors.textMuted}>
                الفلوس بتروح للمندوب مباشرة، والتطبيق مالوش دعوة بيها.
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
