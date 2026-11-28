import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { acceptOffer, cancelOrder, changeFee, getOffers, rejectOffer, type Offer } from '@/api/orders';
import { OfferCard } from '@/components/OfferCard';
import { AppText, Button, Card, OptionButton, ScreenContainer, SectionTitle, TopBar } from '@/components/ui';
import { requestText } from '@/components/VoiceNote';
import { FEE_STEP } from '@/features/orders/limits';
import { isEnded, orderLabel } from '@/features/orders/orderView';
import { ORDER_POLL_MS, useCustomerOrder, useOrderIdParam, useSerialLoader } from '@/features/orders/useCustomerOrder';
import { DEST, type OrderSocketMessage, usePollInterval, useSocketEvent } from '@/realtime/socket';
import { colors, fontSize, radii, spacing } from '@/theme';
import { confirmAction, showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { goBack, resetTo } from '@/utils/nav';

/** "زوّد عرضك" choices: the next 3 steps (server feeStep, 1 EGP) above the current fee, inside the allowed max. */
function bumps(fee: number | null, max: number | null, step: number = FEE_STEP): number[] {
  if (fee == null || max == null) return [];
  const out: number[] = [];
  for (let k = 1; k <= 3; k++) {
    const v = Math.min(max, fee + k * step);
    if (v > fee && !out.includes(v)) out.push(v);
  }
  return out;
}

/** 11-Offers (`?id=`): couriers' offers on a NEW "anything" order — live over the WebSocket, HTTP as fallback. */
export default function OffersScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, error, setOrder } = useCustomerOrder(id);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchOffers = useCallback(async () => {
    if (id == null) return;
    try {
      setOffers(await getOffers(id));
    } catch {
      // keep the last list; the order poll shows connection problems
    }
  }, [id]);
  const loadOffers = useSerialLoader(fetchOffers);
  const every = usePollInterval(ORDER_POLL_MS);

  // OFFER_CREATED / UPDATED / WITHDRAWN (and anything else about this order) → re-read the list
  useSocketEvent<OrderSocketMessage>(id != null ? DEST.orders : null, (m) => {
    if (m.orderId === id) loadOffers();
  });

  useFocusEffect(
    useCallback(() => {
      loadOffers();
      const t = setInterval(loadOffers, every);
      return () => clearInterval(t);
    }, [loadOffers, every]),
  );

  // Once a courier has it (accepted the fee, or an offer was accepted) → tracking. Cancelled / expired → popup.
  useEffect(() => {
    if (!order) return;
    if (order.status !== 'new' && !isEnded(order.status)) {
      router.replace({ pathname: '/tracking', params: { id: String(order.id) } });
    } else if (order.status === 'expired') {
      showErrorPopup('محدش من المناديب قبل الطلب في الوقت ده. جرّب تطلب تاني بسعر أعلى.', 'الطلب انتهى', () => resetTo('/orders'));
    } else if (order.status === 'cancelled') {
      resetTo('/orders');
    }
  }, [order]);

  if (id == null) {
    return <Missing />;
  }

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      showErrorPopup(errorMessage(e));
      if (e instanceof ApiError && (e.code === 'OFFER_NOT_FOUND' || e.code === 'OFFER_NOT_AVAILABLE')) loadOffers();
    } finally {
      setBusy(false);
    }
  };

  const accept = (o: Offer) =>
    run(async () => {
      const updated = await acceptOffer(id, o.id);
      setOrder(updated);
    });
  const reject = (o: Offer) =>
    run(async () => {
      await rejectOffer(id, o.id);
      setOffers((cur) => cur?.filter((x) => x.id !== o.id) ?? null);
    });
  const raise = (fee: number) =>
    run(async () => {
      setOrder(await changeFee(id, fee));
    });
  const cancel = () =>
    confirmAction('إلغاء الطلب', 'متأكد إنك عايز تلغي الطلب؟', 'إلغاء الطلب', () =>
      run(async () => {
        await cancelOrder(id);
        resetTo('/home');
      }),
    );

  // fixed-price orders (count offers on "order anything") have no proposal: their price is the fee
  const fee = order?.customerFee ?? (order?.priceType === 'fixed' ? order.minFee : null);
  const list = offers ?? [];

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title="عروض المناديب"
          subtitle={`أوردر ${orderLabel(order?.orderNumber, id)} · طلبك اتبعت للمناديب القريبين`}
          onBack={() => goBack('/home')}
          paddingBottom={20}>
          <View style={styles.summary}>
            <View style={styles.flex}>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                {order?.priceType === 'fixed' ? 'سعر التوصيل' : 'عرضك لسعر التوصيل'}
              </AppText>
              <AppText size={fontSize.h2} weight="extrabold" color={colors.textOnPrimary}>
                {fee != null ? money(fee) : '—'}
              </AppText>
            </View>
            <View style={styles.wish}>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                طلبك
              </AppText>
              <AppText size={fontSize.body2} weight="semibold" color={colors.textOnPrimary} numberOfLines={1}>
                {order?.type === 'shops' ? order.stops.map((s) => s.shopName).join(' + ') : requestText(order?.description, !!order?.voiceNote)}
              </AppText>
            </View>
          </View>
        </TopBar>
      }
      contentStyle={styles.body}>
      {!order && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {error && !order ? (
        <AppText size={fontSize.body} color={colors.dangerText} center>
          {error}
        </AppText>
      ) : null}

      <View style={styles.live}>
        <View style={styles.ring}>
          <View style={styles.dot} />
        </View>
        <AppText size={fontSize.body} weight="bold">
          {list.length ? `وصلك ${ar(list.length)} ${list.length === 1 ? 'عرض' : 'عروض'} لحد دلوقتي` : 'مستنيين عروض المناديب...'}
        </AppText>
      </View>

      {list.map((o) => (
        <OfferCard key={o.id} offer={o} yourFee={fee} orderPlaces={order?.placesCount ?? null} busy={busy} onReject={() => reject(o)} onAccept={() => accept(o)} />
      ))}

      {order?.status === 'new' ? (
        <>
          {bumps(fee, order.maxFee, order.feeStep).length ? (
            <Card padding={spacing.xl} gap={spacing.ml}>
              <SectionTitle>محدش عاجبك؟ زوّد عرضك</SectionTitle>
              <View style={styles.bumps}>
                {bumps(fee, order.maxFee, order.feeStep).map((v) => (
                  <OptionButton key={v} size="chip" label={money(v)} selected={false} onPress={() => raise(v)} />
                ))}
              </View>
              <AppText size={fontSize.sm} color={colors.textMuted}>
                {`العرض الجديد بيوصل لكل المناديب القريبين تاني · أقصى سعر ${money(order.maxFee ?? 0)}`}
              </AppText>
            </Card>
          ) : null}
          <Button variant="danger" title="إلغاء الطلب" onPress={cancel} loading={busy} style={styles.cancel} />
        </>
      ) : null}
    </ScreenContainer>
  );
}

/** Opened without an order (e.g. an old notification). */
function Missing() {
  return (
    <ScreenContainer statusBar="light" header={<TopBar title="عروض المناديب" onBack={() => goBack('/home')} />} contentStyle={styles.body}>
      <AppText size={fontSize.body} color={colors.textMuted} center>
        مفيش طلب مفتوح دلوقتي. تقدر تشوف طلباتك من &quot;طلباتي&quot;.
      </AppText>
      <Button title="طلباتي" onPress={() => resetTo('/orders')} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.primaryLight,
    borderRadius: radii.input,
  },
  wish: { alignItems: 'flex-end', maxWidth: '55%' },
  body: { padding: spacing.xxl, gap: spacing.lg },
  live: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ring: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.successBg, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.success },
  bumps: { flexDirection: 'row', gap: spacing.md },
  cancel: { borderRadius: radii.input },
});
