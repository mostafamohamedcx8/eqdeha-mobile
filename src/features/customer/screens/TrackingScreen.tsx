import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { cancelOrder, stopActive, type CustomerOrder, type Invoice } from '@/api/orders';
import { LockIcon, ReceiptIcon } from '@/components/icons';
import {
  AppText,
  Button,
  Card,
  Divider,
  KeyValueRow,
  LinkText,
  Notice,
  ScreenContainer,
  SectionTitle,
  StatusPill,
  StatusStepper,
  TopBar,
} from '@/components/ui';
import { requestText } from '@/components/VoiceNote';
import { courierView, isDone, isEnded, orderLabel, placeName, trackingSteps, trackingSubtitle, walletNumberText } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { useUnreadCount } from '@/features/chat/useUnreadCount';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { confirmAction, showErrorPopup, showInfo } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { resetTo } from '@/utils/nav';

import { CourierCard } from '../components/CourierCard';
import { PaymentProofCard } from '../components/PaymentProofCard';
import { ShopFlowCard } from '../components/ShopFlowCard';

const CANCELLABLE = ['new', 'accepted', 'to_shop', 'buying'];

/** 12-Tracking (`?id=`): live order status (re-read every 5 s), invoices as they arrive, cancel before the first invoice. */
export default function TrackingScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, invoices, error, setOrder } = useCustomerOrder(id, { withInvoices: true });
  const [cancelling, setCancelling] = useState(false);
  const myId = useSession((s) => s.user?.id ?? null);
  const unread = useUnreadCount(id, myId, !!order?.courier);

  // Leave the screen when the order moves somewhere it doesn't show.
  useEffect(() => {
    if (!order) return;
    if (order.status === 'new' && order.priceType === 'negotiable') {
      router.replace({ pathname: '/offers', params: { id: String(order.id) } });
    } else if (isDone(order.status)) {
      router.replace({ pathname: order.ratedAt ? '/final-invoice' : '/delivered', params: { id: String(order.id) } });
    }
  }, [order]);

  if (id == null) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="متابعة الأوردر" onBack={() => resetTo('/home')} />} contentStyle={styles.body}>
        <AppText size={fontSize.body} color={colors.textMuted} center>
          مفيش أوردر مفتوح دلوقتي. تقدر تشوف طلباتك من &quot;طلباتي&quot;.
        </AppText>
        <Button title="طلباتي" onPress={() => resetTo('/orders')} />
      </ScreenContainer>
    );
  }

  if (!order) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="متابعة الأوردر" onBack={() => resetTo('/home')} />} contentStyle={styles.body}>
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

  const cancel = () =>
    confirmAction('إلغاء الأوردر', 'متأكد إنك عايز تلغي الأوردر؟', 'إلغاء الأوردر', async () => {
      setCancelling(true);
      try {
        setOrder(await cancelOrder(order.id));
        resetTo('/home');
      } catch (e) {
        showErrorPopup(errorMessage(e));
      } finally {
        setCancelling(false);
      }
    });

  const { steps, current } = trackingSteps(order);
  const latest = [...invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const ended = isEnded(order.status);
  // dashboard shop: only until the shop accepts
  const atShop = order.status === 'shop_pending' || order.status === 'preparing';
  const canCancel = order.shop ? order.status === 'shop_pending' : CANCELLABLE.includes(order.status) && invoices.length === 0;
  // transfer + a restaurant: its food goes to the restaurant; a normal shop's items + the fee go to the courier
  const foodPaidToShop = !!order.shop && order.paymentMethod === 'transfer';
  const mixed = foodPaidToShop && order.stops.some((s) => !s.managed && stopActive(s));
  const courier = order.courier ? courierView(order.courier) : null;

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title={`أوردر ${orderLabel(order.orderNumber, order.id)}`}
          subtitle={trackingSubtitle(order)}
          onBack={() => resetTo('/home')}
          radius={radii.header}
          paddingBottom={20}>
          {courier ? (
            <CourierCard courier={courier} unread={unread} orderId={order.id} />
          ) : !ended && !atShop ? (
            <View style={styles.searching}>
              <ActivityIndicator color={colors.primary} />
              <AppText size={fontSize.body} weight="bold" style={styles.flex}>
                طلبك اتبعت للمناديب القريبين، أول ما حد يقبله هيظهر هنا
              </AppText>
            </View>
          ) : null}
        </TopBar>
      }
      contentStyle={styles.body}>
      {ended ? <EndedNotice order={order} /> : null}

      <ShopFlowCard order={order} invoices={invoices} onChange={setOrder} />

      {latest && !ended && !atShop ? (
        <Pressable
          onPress={() => router.push({ pathname: '/invoice', params: { id: String(order.id), invoice: String(latest.id) } })}
          accessibilityRole="button"
          style={styles.invoiceBanner}>
          <View style={styles.invoiceIcon}>
            <ReceiptIcon color={colors.accentText} />
          </View>
          <View style={styles.flex}>
            <AppText size={fontSize.md} weight="extrabold" color={colors.accentText}>
              {latest.shopName ? `فاتورة جديدة من ${latest.shopName}` : (order.placesCount ?? 1) > 1 ? `وصلت فاتورة ${placeName(latest.placeNo, order.placesCount ?? 1)}` : 'فاتورة طلبك وصلت'}
            </AppText>
            <AppText size={fontSize.body2} color={colors.warningText}>
              {`${money(latest.total)} · ${invoices.length === 1 ? 'المندوب اشترى أول حاجة' : `${ar(invoices.length)} فواتير لحد دلوقتي`}`}
            </AppText>
          </View>
          <AppText size={fontSize.body2} weight="extrabold" color={colors.accentText}>
            شوفها
          </AppText>
        </Pressable>
      ) : null}

      {/* fixed-price "order anything": a courier says it needs another number of places → their offer */}
      {order.status === 'new' && order.priceType === 'fixed' && order.pendingOffers > 0 ? (
        <Card padding={spacing.xl} gap={spacing.ml}>
          <SectionTitle>مندوب بيقول طلبك محتاج عدد أماكن تاني</SectionTitle>
          <AppText size={fontSize.body2} color={colors.textMuted}>
            شوف العرض ووافق أو ارفض. ولو مندوب تاني قبل طلبك بعددك، بيمشي بعددك وسعرك
          </AppText>
          <Button title="شوف العرض" weight="extrabold" onPress={() => router.push({ pathname: '/offers', params: { id: String(order.id) } })} />
        </Card>
      ) : null}

      {!ended ? (
        <Card padding={spacing.xxl} gap={spacing.lg}>
          <StatusStepper current={current} steps={steps} />
        </Card>
      ) : null}

      {!ended && order.courier ? <PaymentProofCard order={order} invoices={invoices} /> : null}

      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>{order.type === 'shops' ? 'المحلات في الأوردر' : 'طلبك'}</SectionTitle>
        <OrderLines order={order} invoices={invoices} />
        <Divider />
        <KeyValueRow
          label="التوصيل"
          value={money(order.deliveryFee ?? order.customerFee ?? order.minFee ?? 0)}
          color={colors.textMuted}
          valueColor={colors.text}
          valueWeight="bold"
        />
        <KeyValueRow
          label="الدفع"
          value={mixed ? 'الأكل: تحويل للمطعم · المحل التاني والتوصيل: للمندوب' : foodPaidToShop ? 'الأكل: تحويل للمحل · التوصيل: للمندوب' : order.paymentMethod === 'transfer' ? 'للمندوب: تحويل' : 'للمندوب: كاش'}
          color={colors.textMuted}
          valueColor={colors.text}
          valueWeight="bold"
        />
        {courier?.wallet ? (
          <KeyValueRow
            label="محفظة المندوب"
            color={colors.textMuted}
            value={
              <AppText size={fontSize.body} weight="bold">
                {`${courier.wallet.label} ${walletNumberText(courier.wallet.number)}`}
              </AppText>
            }
          />
        ) : null}
        {invoices.length ? (
          <LinkText weight="bold" size={fontSize.body2} onPress={() => router.push({ pathname: '/final-invoice', params: { id: String(order.id) } })}>
            شوف الفاتورة النهائية لحد دلوقتي
          </LinkText>
        ) : null}
      </Card>

      {ended ? null : canCancel ? (
        <>
          <Button variant="danger" title="إلغاء الأوردر" onPress={cancel} loading={cancelling} style={styles.cancel} />
          <AppText size={fontSize.sm} color={colors.textMuted} center>
            {order.shop
              ? 'تقدر تلغي لحد ما المحل يوافق ويبدأ يحضّر.'
              : 'تقدر تلغي لحد ما المندوب يعمل أول فاتورة. المندوب يقدر يلغي لحد ما يستلم الحاجة من المحل، وساعتها طلبك بيرجع لباقي المناديب أوتوماتيك.'}
          </AppText>
        </>
      ) : (
        <Notice tone="neutral" icon={<LockIcon size={20} color={colors.textMuted} strokeWidth={2} />}>
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
            {order.shop ? 'مينفعش تلغي دلوقتي لأن المحل بدأ يحضّر طلبك. لو في مشكلة كلّم' : 'مينفعش تلغي دلوقتي لأن المندوب اشترى أول حاجة. لو في مشكلة كلّم المندوب أو'}{' '}
            <LinkText weight="bold" onPress={() => showInfo('الدعم', 'فريق الدعم هيتواصل معاك على رقمك في أقرب وقت.')}>
              الدعم
            </LinkText>
            .
          </AppText>
        </Notice>
      )}
    </ScreenContainer>
  );
}

/** Shops (with their invoice state), or the "anything" / "anywhere" request. */
function OrderLines({ order, invoices }: { order: CustomerOrder; invoices: Invoice[] }) {
  if (order.type === 'anywhere') {
    // one place, one invoice
    const done = invoices.length > 0;
    const where = [order.pickup?.areaName, order.pickup?.address].filter(Boolean).join('، ');
    return (
      <>
        <KeyValueRow label={requestText(order.description, !!order.voiceNote)} value={<StatusPill label={done ? 'الفاتورة وصلت' : 'لسه'} tone={done ? 'warning' : 'neutral'} />} />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`من ${where || 'نقطة على الخريطة'}`}
        </AppText>
      </>
    );
  }
  if (order.type === 'anything') {
    const n = order.placesCount ?? 1;
    const got = new Set(invoices.map((i) => i.placeNo ?? 1)).size; // one invoice per place
    const done = got >= n;
    return (
      <>
        <KeyValueRow
          label={requestText(order.description, !!order.voiceNote)}
          value={
            <StatusPill
              label={done ? (n > 1 ? 'كل الفواتير وصلت' : 'الفاتورة وصلت') : got ? `${ar(got)} من ${ar(n)} فواتير` : 'لسه'}
              tone={got ? 'warning' : 'neutral'}
            />
          }
        />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`من ${order.pickup?.address ?? '—'} · ${ar(n)} ${n === 1 ? 'مكان' : 'أماكن'}`}
        </AppText>
      </>
    );
  }
  return (
    <>
      {order.stops.map((s) => {
        const invoiced = invoices.some((i) => i.stopId === s.id);
        return (
          <View key={s.id} style={styles.stop}>
            <KeyValueRow
              label={`${ar(s.seq)}. ${s.shopName}`}
              value={
                !stopActive(s) ? (
                  <StatusPill label={s.shopStatus === 'rejected' ? 'رفض الطلب' : 'مردّش'} tone="danger" />
                ) : (
                  <StatusPill label={invoiced ? 'الفاتورة وصلت' : s.managed || (order.shop && s.managed === undefined) ? 'المحل بيسعّر' : 'لسه'} tone={invoiced ? 'warning' : 'neutral'} />
                )
              }
            />
            {/* products picked from a dashboard shop */}
            {s.items?.map((it, k) => (
              <KeyValueRow
                key={k}
                label={`${it.name} × ${ar(it.quantity)}`}
                value={money(it.lineTotal)}
                size={fontSize.body2}
                color={colors.textMuted}
              />
            ))}
          </View>
        );
      })}
    </>
  );
}

function EndedNotice({ order }: { order: CustomerOrder }) {
  const text =
    order.status === 'expired'
      ? 'محدش من المناديب قبل الأوردر في الوقت ده. تقدر تطلب تاني.'
      : order.cancelledBy === 'customer'
        ? 'إنت لغيت الأوردر ده.'
        : `الأوردر اتلغى${order.cancelReason ? ` · السبب: ${order.cancelReason}` : ''}.`;
  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <AppText size={fontSize.body} lineHeight={1.6}>
        {text}
      </AppText>
      <Button title="اطلب تاني" onPress={() => resetTo('/home')} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: spacing.xxl, gap: spacing.lg },
  searching: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radii.card },
  invoiceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
    backgroundColor: colors.accentLight,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radii.button,
  },
  invoiceIcon: { width: 42, height: 42, borderRadius: radii.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  cancel: { height: 50, borderRadius: radii.input, backgroundColor: colors.surface },
  stop: { gap: spacing.xs },
});
