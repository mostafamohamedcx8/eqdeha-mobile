import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { fileUrl } from '@/api/config';
import { acceptOrder, getFeed, getMyCourierOrders, sendOffer, withdrawOffer, type CourierOrder, type FeedItem } from '@/api/courier';
import { LockIcon, StarFilledIcon } from '@/components/icons';
import { AppText, Avatar, Button, Header, Notice, ScreenContainer, StatusPill } from '@/components/ui';
import { requestText } from '@/components/VoiceNote';
import { courierStatusText, isBeforePickup, isCourierActive } from '@/features/courier/courierFlow';
import { debtView } from '@/features/courier/debt';
import { orderLabel } from '@/features/orders/orderView';
import { useSerialLoader } from '@/features/orders/useCustomerOrder';
import { courierWalletResponse } from '@/mocks/courier';
import { DEST, type OrderSocketMessage, usePollInterval, useSocketEvent } from '@/realtime/socket';
import { useCourier } from '@/store/courier';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup, showInfo } from '@/utils/alert';
import { ar, money } from '@/utils/format';

import { FixedShopsCard, nearbyCountLabel, NegotiableCard, SimpleOrderCard } from '../components/NearbyOrderCards';
import { PlacesOfferBox } from '../components/PlacesOfferBox';

/** HTTP refresh of feed + my orders while the tab is open: 10 s when the WebSocket is down, 60 s when it's up. */
const FEED_POLL_MS = 10_000;
const DAY_MS = 86_400_000;

/** What I earned (delivery fee − commission) from orders delivered since `from`. */
function earnedSince(orders: CourierOrder[], from: number) {
  return orders
    .filter((o) => o.status === 'delivered' || o.status === 'closed')
    .filter((o) => o.deliveredAt && new Date(o.deliveredAt).getTime() >= from)
    .reduce((s, o) => s + (o.deliveryFee - o.commissionAmount), 0);
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** 26-CHome (tab: الأوردرات): online switch, debt, my active orders, and the feed of new orders near me. */
export default function CourierHomeScreen() {
  const c = useCourier();
  const userName = useSession((s) => s.user?.name ?? '');
  const me = c.me;
  const [mine, setMine] = useState<CourierOrder[] | null>(null);
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  /** my price per negotiable order (anything / shops outside the area) on the stepper */
  const [prices, setPrices] = useState<Record<number, number>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  /** delivery fee − commission of orders delivered today / in the last 7 days */
  const [earned, setEarned] = useState({ today: 0, week: 0 });

  const suspended = !!me && me.debtStatus !== 'ok';
  const online = c.online;

  const fetchAll = useCallback(async () => {
    await useCourier.getState().loadMe();
    const state = useCourier.getState();
    const [my, f] = await Promise.all([
      getMyCourierOrders({ size: 100 }).catch(() => null),
      state.online && state.me?.debtStatus === 'ok'
        ? getFeed().then(
            (r) => ({ items: r.items, error: null }),
            (e) => ({ items: [] as FeedItem[], error: errorMessage(e) }),
          )
        : Promise.resolve({ items: [] as FeedItem[], error: null }),
    ]);
    if (my) {
      setMine(my.items);
      const startOfToday = new Date().setHours(0, 0, 0, 0);
      setEarned({
        today: round2(earnedSince(my.items, startOfToday)),
        week: round2(earnedSince(my.items, Date.now() - 7 * DAY_MS)),
      });
    }
    setFeed(f.items);
    setFeedError(f.error);
  }, []);
  const load = useSerialLoader(fetchAll);
  const every = usePollInterval(FEED_POLL_MS, 60_000);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, every);
      return () => clearInterval(t);
    }, [load, every]),
  );

  // Feed cards live: new / fee changed / gone (taken, cancelled, expired).
  useSocketEvent<OrderSocketMessage>(online ? DEST.courierFeed : null, (m) => {
    if (m.event === 'ORDER_NEW' && m.data) {
      const item = m.data as FeedItem;
      setFeed((f) => (f && !f.some((x) => x.id === item.id) ? [item, ...f] : f));
    } else if (m.event === 'ORDER_UPDATED' && m.data) {
      const item = m.data as FeedItem;
      // keep my own pending offer (the pushed card is the same for every courier)
      setFeed((f) => f?.map((x) => (x.id === item.id ? { ...item, myOffer: x.myOffer } : x)) ?? f);
    } else if (m.event === 'ORDER_REMOVED') {
      setFeed((f) => f?.filter((x) => x.id !== m.orderId) ?? f);
    }
  });

  // My orders / offers: accepted offer → open it; rejected → back to the stepper; debt limit / status → reload.
  useSocketEvent<OrderSocketMessage>(DEST.orders, (m) => {
    if (m.event === 'OFFER_ACCEPTED') {
      load();
      showInfo('العميل قبل عرضك', 'الأوردر بقى معاك، يلا ابدأ.');
      router.push({ pathname: '/courier-chat', params: { id: String(m.orderId) } });
    } else if (m.event === 'OFFER_REJECTED') {
      setFeed((f) => f?.map((x) => (x.id === m.orderId ? { ...x, myOffer: null } : x)) ?? f);
    } else {
      load();
    }
  });

  const active = (mine ?? []).filter((o) => isCourierActive(o.status));
  const blocked = active.some((o) => isBeforePickup(o.status));
  const { today, week } = earned;
  const debt = me?.debt ?? c.debt;
  const limit = me?.debtLimit ?? c.debtLimit;
  const pct = limit > 0 ? Math.max(0, Math.min(100, (debt / limit) * 100)) : 0;
  const name = me?.name ?? userName;
  const firstName = name.split(' ')[0] ?? '';

  const toggleOnline = async () => {
    const err = await c.setOnline(!online);
    if (err) showErrorPopup(err);
    else load();
  };

  const act = async (orderId: number, fn: () => Promise<void>) => {
    if (busyId != null) return;
    setBusyId(orderId);
    try {
      await fn();
    } catch (e) {
      showErrorPopup(errorMessage(e));
      if (e instanceof ApiError && ['ORDER_TAKEN', 'ORDER_EXPIRED', 'ORDER_NOT_FOUND', 'OFFER_NOT_ALLOWED'].includes(e.code)) load();
    } finally {
      setBusyId(null);
    }
  };

  const accept = (o: FeedItem) =>
    act(o.id, async () => {
      const taken = await acceptOrder(o.id);
      router.push({ pathname: '/courier-chat', params: { id: String(taken.id) } });
    });

  const priceOf = (o: FeedItem) => prices[o.id] ?? o.fee;
  const changePrice = (o: FeedItem, delta: number) => {
    const min = o.minFee ?? o.fee;
    const max = o.maxFee ?? o.fee;
    setPrices((p) => ({ ...p, [o.id]: Math.min(max, Math.max(min, priceOf(o) + delta)) }));
  };
  const offer = (o: FeedItem) => {
    const price = priceOf(o);
    if (price === o.fee) return accept(o);
    return act(o.id, async () => {
      const sent = await sendOffer(o.id, price);
      setFeed((f) => f?.map((x) => (x.id === o.id ? { ...x, myOffer: sent } : x)) ?? null);
    });
  };
  /** "order anything": "this needs `count` places" → an offer the customer accepts or rejects (before acceptance only) */
  const offerPlaces = (o: FeedItem, count: number, price?: number) =>
    act(o.id, async () => {
      const sent = await sendOffer(o.id, price, count);
      setFeed((f) => f?.map((x) => (x.id === o.id ? { ...x, myOffer: sent } : x)) ?? null);
    });
  const withdraw = (o: FeedItem) =>
    act(o.id, async () => {
      await withdrawOffer(o.id);
      setFeed((f) => f?.map((x) => (x.id === o.id ? { ...x, myOffer: null } : x)) ?? null);
    });

  const list = feed ?? [];

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <Header paddingTop={48} paddingBottom={16} paddingHorizontal={spacing.xxl} radius={26} gap={spacing.lg}>
          <View style={styles.topRow}>
            <Avatar initial={firstName.charAt(0)} uri={fileUrl(me?.photoUrl)} size={44} fontSize={18} />
            <View style={styles.flex}>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                أهلاً يا
              </AppText>
              <AppText size={fontSize.h4} weight="extrabold" color={colors.textOnPrimary}>
                {firstName}
              </AppText>
            </View>
            <Pressable
              onPress={() => router.push('/courier-points')}
              accessibilityRole="button"
              accessibilityLabel={`نقاطك ${ar(c.points)} نقطة`}
              style={styles.pointsPill}>
              <StarFilledIcon size={16} />
              <AppText size={fontSize.body2} weight="extrabold" color={colors.textOnPrimary}>
                {ar(c.points)}
              </AppText>
            </Pressable>
            <Pressable
              onPress={toggleOnline}
              disabled={c.switching || !me}
              accessibilityRole="switch"
              accessibilityState={{ checked: online, busy: c.switching }}
              style={[styles.online, online ? styles.onlineOn : styles.onlineOff]}>
              {c.switching ? (
                <ActivityIndicator size="small" color={online ? colors.successText : colors.textOnPrimary} />
              ) : (
                <View style={[styles.onlineDot, { backgroundColor: online ? colors.success : colors.placeholder }]} />
              )}
              <AppText size={fontSize.body2} weight="extrabold" color={online ? colors.successText : colors.textOnPrimaryMuted}>
                {online ? 'متاح' : 'مش متاح'}
              </AppText>
            </Pressable>
          </View>

          <View style={styles.stats}>
            <Pressable onPress={() => router.push('/courier-earnings')} accessibilityRole="button" accessibilityLabel="أرباحي" style={styles.stat}>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                أرباحك النهارده
              </AppText>
              <AppText size={fontSize.h3} weight="extrabold" color={colors.textOnPrimary}>
                {money(today)}
              </AppText>
              <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted}>
                {`آخر ٧ أيام: ${money(week)}`}
              </AppText>
            </Pressable>
            <Pressable onPress={() => router.navigate('/courier-wallet')} accessibilityRole="button" accessibilityLabel="المحفظة" style={[styles.stat, styles.statGap]}>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                {debtView(debt).label}
              </AppText>
              <AppText size={fontSize.h3} weight="extrabold" color={debt >= limit ? colors.dangerSoft : debt < 0 ? colors.accent : colors.textOnPrimary}>
                {debtView(debt).amount}
              </AppText>
              <View style={styles.debtTrack}>
                <View style={[styles.debtFill, { width: `${pct}%`, backgroundColor: pct >= 80 ? colors.danger : colors.accent }]} />
              </View>
              <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted}>
                {`الحساب بيقف عند −${ar(limit)}`}
              </AppText>
            </Pressable>
          </View>
        </Header>
      }
      contentStyle={styles.body}>
      {!me && c.meError ? (
        <Notice tone="neutral">
          <AppText size={fontSize.body2} color={colors.dangerText}>
            {c.meError}
          </AppText>
        </Notice>
      ) : null}

      {suspended ? (
        <View style={styles.suspended}>
          <AppText size={fontSize.xl} weight="extrabold" color={colors.dangerText}>
            {me?.debtStatus === 'suspended_pending' ? 'كمّل أوردرك، وبعده الحساب هيقف' : 'حسابك واقف مؤقتاً'}
          </AppText>
          <AppText size={fontSize.body} lineHeight={1.6} color={colors.dangerDeep}>
            {`وصلت لـ −${ar(limit)} ج عمولة. سدّدها وارفع صورة التحويل، وهيتفتحلك علطول سلفة ${ar(courierWalletResponse.data.advance)} ج تكمّل بيها شغل لحد ما الإدارة تأكد.`}
          </AppText>
          <Button variant="dangerSolid" title="سدّد دلوقتي" weight="extrabold" onPress={() => router.navigate('/courier-wallet')} style={styles.payNow} />
        </View>
      ) : null}

      {active.map((o) => (
        <Pressable
          key={o.id}
          onPress={() => router.push({ pathname: '/courier-chat', params: { id: String(o.id) } })}
          accessibilityRole="button"
          style={styles.currentCard}>
          <View style={styles.rowBetween}>
            <AppText size={fontSize.md} weight="extrabold">
              {`أوردرك الحالي ${orderLabel(o.orderNumber, o.id)}`}
            </AppText>
            <StatusPill label={courierStatusText(o, [])} tone="primary" />
          </View>
          <AppText size={fontSize.body2} color={colors.textMuted}>
            {`${o.type === 'shops' ? o.stops.map((s) => s.shopName).join('، ') : requestText(o.description, !!o.voiceNote)} · العميل ${o.customer.name.split(' ')[0]}`}
          </AppText>
          <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
            افتح الأوردر ←
          </AppText>
        </Pressable>
      ))}

      {blocked && !suspended ? (
        <Notice icon={<LockIcon size={20} color={colors.accentIcon} strokeWidth={2} />}>
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.warningText}>
            تقدر تقبل أوردر جديد بعد ما تستلم الحاجة من المحل في أوردرك الحالي.
          </AppText>
        </Notice>
      ) : null}

      {!suspended && me && !online ? (
        <Notice tone="neutral">
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
            إنت مش متاح دلوقتي، ومش هتوصلك أوردرات جديدة. دوس على «مش متاح» فوق عشان ترجع تشتغل.
          </AppText>
        </Notice>
      ) : null}

      {!suspended && online ? (
        <>
          <AppText size={fontSize.body} weight="bold">
            {nearbyCountLabel(list.length)}
          </AppText>
          {feed == null ? <ActivityIndicator color={colors.primary} /> : null}
          {feedError ? (
            <AppText size={fontSize.body2} color={colors.dangerText}>
              {feedError}
            </AppText>
          ) : null}
          {feed != null && !feedError && list.length === 0 ? (
            <AppText size={fontSize.body2} color={colors.textMuted} center>
              مفيش أوردرات جديدة جنبك دلوقتي، هنحدّث القايمة لوحدها.
            </AppText>
          ) : null}
          {list.map((o) => {
            const busy = busyId === o.id;
            const places =
              o.type === 'anything' ? (
                <PlacesOfferBox order={o} locked={blocked} busy={busy} onSend={(c, p) => offerPlaces(o, c, p)} onWithdraw={() => withdraw(o)} />
              ) : null;
            if (o.priceType === 'negotiable')
              return (
                <NegotiableCard
                  key={o.id}
                  order={o}
                  offer={priceOf(o)}
                  locked={blocked}
                  busy={busy}
                  onChange={(d) => changePrice(o, d)}
                  onSend={() => offer(o)}
                  onWithdraw={() => withdraw(o)}
                  extra={places}
                />
              );
            if (o.type !== 'shops' || o.stops.length > 1)
              return <FixedShopsCard key={o.id} order={o} locked={blocked} busy={busy} onAccept={() => accept(o)} extra={places} />;
            return <SimpleOrderCard key={o.id} order={o} locked={blocked} busy={busy} onAccept={() => accept(o)} />;
          })}
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  pointsPill: { height: 38, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.ml, borderRadius: radii.pill, backgroundColor: colors.primaryLight },
  online: { height: 38, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radii.pill },
  onlineOn: { backgroundColor: colors.successBg },
  onlineOff: { backgroundColor: colors.primaryLight },
  onlineDot: { width: 10, height: 10, borderRadius: 5 },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, paddingVertical: spacing.ml, paddingHorizontal: spacing.lg, borderRadius: radii.input, backgroundColor: colors.primaryLight },
  statGap: { gap: spacing.xs },
  debtTrack: { height: 6, borderRadius: 3, backgroundColor: colors.primary, overflow: 'hidden', flexDirection: 'row' },
  debtFill: { height: '100%' },
  body: { paddingTop: spacing.lg, paddingHorizontal: spacing.xxl, paddingBottom: spacing.xxl, gap: spacing.lg },
  suspended: { gap: spacing.md, padding: spacing.xxl, borderRadius: radii.card, backgroundColor: colors.dangerBg, borderWidth: 1, borderColor: colors.danger },
  payNow: { borderRadius: radii.md },
  currentCard: { gap: spacing.sm, padding: spacing.xl, borderRadius: radii.card, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
