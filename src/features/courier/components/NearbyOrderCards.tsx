import { Pressable, StyleSheet, View } from 'react-native';

import type { FeedItem } from '@/api/courier';
import { AppText, Button, Card, StatusPill } from '@/components/ui';
import { OrderVoiceNotes, requestText } from '@/components/VoiceNote';
import { shopsWord, timeText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';

/*
 * Cards of 26-CHome's feed, built from GET /courier/orders/available items (and the ORDER_NEW push).
 * The courier sees the FULL pickup and delivery addresses as the customer typed them (street, building, floor,
 * apartment, landmark) — never the customer's name or phone before accepting.
 * Kilometers: only on "from anywhere" cards (the road km the price range is made of); the other cards keep the
 * product decision of no numbers (the feed is still sorted nearest first).
 */

/** ISO → "دلوقتي" / "من ٣ دقايق" / "من ساعة" */
export function agoText(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'دلوقتي';
  if (min === 1) return 'من دقيقة';
  if (min < 60) return `من ${ar(min)} ${min <= 10 ? 'دقايق' : 'دقيقة'}`;
  const h = Math.round(min / 60);
  return h === 1 ? 'من ساعة' : `من ${ar(h)} ساعات`;
}

const payText = (o: FeedItem) => (o.paymentMethod === 'transfer' ? 'الدفع تحويل' : 'الدفع كاش');
/** What I keep after the app's commission (computed by the server). */
const share = (o: FeedItem) => o.myEarnings ?? Math.round((o.fee - o.myCommission) * 100) / 100;
/** "عمولة ٥ ج · ليك ١٥ ج" under the full fee, so the courier sees exactly what the delivery pays them. */
const earnText = (o: FeedItem) => `عمولة ${money(o.myCommission)} · ليك ${money(share(o))}`;
/** "ش. الترعة، عمارة ١٢، الدور ٣، شقة ٥، جنب الصيدلية" — the whole delivery address as the customer entered it. */
const fullDropoff = (o: FeedItem) => {
  const d = o.dropoff;
  if (!d) return o.dropoffAddress;
  return [d.address, d.building && `عمارة ${d.building}`, d.floor && `الدور ${d.floor}`, d.apartment && `شقة ${d.apartment}`, d.landmark]
    .filter(Boolean)
    .join('، ');
};
/** Shops orders may have a typed address with no map point: say so, the courier will need the chat. */
const dropText = (o: FeedItem) => (o.dropoffHasLocation === false ? `${fullDropoff(o)} (عنوان مكتوب، من غير خريطة)` : fullDropoff(o));
/** "from anywhere": "٤ كم بالعربية · من ٢٤ لـ ٣٢ ج" (the km are fixed when the order was placed). */
const kmText = (o: FeedItem) =>
  o.type === 'anywhere' && o.distanceKm != null
    ? `${ar(o.distanceKm)} كم بالعربية · من ${money(o.minFee ?? o.fee)} لـ ${money(o.maxFee ?? o.fee)}`
    : null;

/** Accept button, or the grey "finish your order first" box while busy. */
function AcceptOrLocked({ locked, onAccept, label, small, busy }: { locked: boolean; onAccept: () => void; label: string; small?: boolean; busy?: boolean }) {
  if (locked) {
    return (
      <View style={[styles.locked, small && styles.lockedSm]}>
        <AppText size={small ? fontSize.sm : fontSize.body2} weight="bold" color={colors.disabledText}>
          استلم أوردرك الأول
        </AppText>
      </View>
    );
  }
  return <Button title={label} weight="extrabold" textSize={small ? 14 : 15} onPress={onAccept} loading={busy} style={small ? styles.acceptSm : styles.accept} />;
}

/** Dashboard shop: the food is being prepared (ready ~ time; the shop's bill is final). Else the closed-shop hint. */
function ClosedHint({ show, shop }: { show: boolean; shop?: FeedItem['shop'] }) {
  if (shop) {
    return (
      <AppText size={fontSize.sm} weight="semibold" color={colors.successText}>
        {`المحل بيحضّر الأوردر${shop.readyAt ? ` · جاهز حوالي ${timeText(shop.readyAt)}` : ''}${shop.itemsPaidToShop ? ' · مدفوع للمحل' : ''}`}
      </AppText>
    );
  }
  if (!show) return null;
  return (
    <AppText size={fontSize.sm} weight="semibold" color={colors.warningText}>
      المحل ممكن يكون مقفول دلوقتي
    </AppText>
  );
}

type CardProps = {
  order: FeedItem;
  locked: boolean;
  busy?: boolean;
  onAccept: () => void;
  /** "order anything": the places-count offer box (PlacesOfferBox), shown above the accept button */
  extra?: React.ReactNode;
};

/** Fixed-price order from several shops, with the shops → drop-off route. */
export function FixedShopsCard({ order, locked, busy, onAccept, extra }: CardProps) {
  const first = order.stops[0];
  const anything = order.type !== 'shops';
  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <View style={styles.head}>
        <StatusPill label={order.type === 'anywhere' ? 'سعر ثابت · من أي مكان' : anything ? 'سعر ثابت · اطلب أي حاجة' : 'سعر ثابت · من المحلات'} tone="primary" compact />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {agoText(order.createdAt)}
        </AppText>
      </View>
      <View style={styles.route}>
        <View style={styles.rail}>
          <View style={styles.ring} />
          <View style={styles.railLine} />
          <View style={styles.dotEnd} />
        </View>
        <View style={styles.routeTexts}>
          <View>
            <AppText size={fontSize.md} weight="bold">
              {anything ? `"${requestText(order.description, !!order.voiceNote)}"` : order.stops.map((s) => s.shopName).join(' + ')}
            </AppText>
            <AppText size={fontSize.sm} color={colors.textMuted}>
              {anything
                ? buyFrom(order)
                : `${shopsWord(order.stops.length)} · ${first?.shopStreet ?? ''}`}
            </AppText>
            <ClosedHint show={order.closedWarning} shop={order.shop} />
          </View>
          <View>
            <AppText size={fontSize.body} weight="bold">
              {dropText(order)}
            </AppText>
            <AppText size={fontSize.sm} color={colors.textMuted}>
              {payText(order)}
            </AppText>
            {kmText(order) ? (
              <AppText size={fontSize.sm} weight="bold" color={colors.primary}>
                {kmText(order)}
              </AppText>
            ) : null}
          </View>
        </View>
      </View>
      <OrderVoiceNotes order={order} />
      {extra}
      <View style={styles.foot}>
        <View>
          <AppText size={fontSize.h3} weight="extrabold">
            {money(order.fee)}
          </AppText>
          <AppText size={fontSize.xs} color={colors.textMuted}>
            {earnText(order)}
          </AppText>
        </View>
        {order.myOffer?.placesCount ? (
          // my places-count offer is waiting: accepting the customer's count now would contradict it → withdraw first
          <AppText size={fontSize.sm} color={colors.textMuted} style={styles.waitHint}>
            مستني رد العميل على عرضك، أو اسحبه عشان تقبل بعدده
          </AppText>
        ) : (
          <AcceptOrLocked locked={locked} busy={busy} onAccept={onAccept} label="اقبل وابدأ" />
        )}
      </View>
    </Card>
  );
}

/** Small fixed-price order (one shop). */
export function SimpleOrderCard({ order, locked, busy, onAccept }: CardProps) {
  const s = order.stops[0];
  return (
    <Card padding={spacing.xl} style={styles.simple}>
      <View style={styles.flex}>
        <View style={styles.startSelf}>
          <StatusPill label="سعر ثابت" tone="primary" compact />
        </View>
        <AppText size={fontSize.md} weight="bold" style={styles.simpleName}>
          {s?.shopName ?? ''}
        </AppText>
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`${s?.shopStreet ?? ''} ← ${dropText(order)}`}
        </AppText>
        <ClosedHint show={order.closedWarning} shop={order.shop} />
      </View>
      <View style={styles.simpleEnd}>
        <AppText size={fontSize.h4} weight="extrabold">
          {money(order.fee)}
        </AppText>
        <AppText size={fontSize.xs} color={colors.textMuted}>
          {earnText(order)}
        </AppText>
        <AcceptOrLocked locked={locked} busy={busy} onAccept={onAccept} label="اقبل" small />
      </View>
    </Card>
  );
}

type AnythingProps = {
  order: FeedItem;
  /** my price on the stepper (starts at the customer's fee) */
  offer: number;
  locked: boolean;
  busy?: boolean;
  onChange: (delta: number) => void;
  /** offer == customer's fee → accept the order; else send an offer */
  onSend: () => void;
  onWithdraw: () => void;
  /** "order anything": the places-count offer box (PlacesOfferBox) */
  extra?: React.ReactNode;
};

/** Where the courier buys, the full text the customer typed: "من محل كشري، ش. الترعة" (anywhere: one place) or "من … · ٣ أماكن" (anything). */
const buyFrom = (o: FeedItem) =>
  o.type === 'anywhere'
    ? `من ${[o.areaName, o.pickupAddress].filter(Boolean).join('، ') || '—'}`
    : `من ${o.pickupAddress ?? '—'} · ${placesText(o)}`;

/** "٣ أماكن" — anything orders' places count. */
const placesText = (o: FeedItem) => {
  const n = o.placesCount ?? 1;
  return `${ar(n)} ${n === 1 ? 'مكان' : 'أماكن'}`;
};

/** My net for a price: price − commission (rate frozen at acceptance; the feed shows the current one). */
const netFor = (o: FeedItem, price: number) => Math.round((price - (price * o.commissionRate) / 100) * 100) / 100;

/**
 * Negotiable order (anything orders, and shop orders outside the service area): the customer's price + a
 * counter-offer stepper (− value +) that never leaves the allowed range, with my net after commission.
 */
export function NegotiableCard({ order, offer, locked, busy, onChange, onSend, onWithdraw, extra }: AnythingProps) {
  const same = offer === order.fee;
  const min = order.minFee ?? order.fee;
  const max = order.maxFee ?? order.fee;
  // 1 EGP at a time (server config fee_step); every offer is a whole number inside min..max
  const step = order.feeStep ?? 1;
  const mine = order.myOffer;
  const shops = order.type === 'shops';
  const where = shops
    ? (order.stops[0]?.shopStreet ?? '')
    : buyFrom(order);
  const pill = order.outsideKm ? 'برة المنطقة · العميل حاطط السعر' : 'العميل حاطط السعر';
  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <View style={styles.head}>
        <StatusPill label={pill} tone="warning" compact />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {agoText(order.createdAt)}
        </AppText>
      </View>
      <AppText size={fontSize.md} weight="bold" lineHeight={1.6}>
        {shops ? order.stops.map((s) => s.shopName).join(' + ') : `"${requestText(order.description, !!order.voiceNote)}"`}
      </AppText>
      <OrderVoiceNotes order={order} />
      <ClosedHint show={order.closedWarning} shop={order.shop} />
      <AppText size={fontSize.sm} color={colors.textMuted}>
        {`${where} ← ${dropText(order)}`}
      </AppText>
      {kmText(order) ? (
        <AppText size={fontSize.sm} weight="bold" color={colors.primary}>
          {kmText(order)}
        </AppText>
      ) : null}
      {extra}
      <View style={styles.offerBox}>
        <View style={styles.head}>
          <AppText size={fontSize.body2} color={colors.textMuted}>
            العميل عارض
          </AppText>
          <View>
            <AppText size={fontSize.h4} weight="extrabold">
              {money(order.fee)}
            </AppText>
            <AppText size={fontSize.xs} color={colors.textMuted}>
              {earnText(order)}
            </AppText>
          </View>
        </View>
        {mine?.placesCount ? null : mine ? (
          <View style={styles.sent}>
            <View style={styles.sentDot} />
            <AppText size={fontSize.body2} weight="bold" color={colors.primary} style={styles.flex}>
              {`عرضك ${money(mine.price)} اتبعت، مستني رد العميل`}
            </AppText>
            <Pressable onPress={onWithdraw} accessibilityRole="button" hitSlop={6} disabled={busy}>
              <AppText size={fontSize.sm} weight="bold" color={colors.dangerStrong}>
                اسحبه
              </AppText>
            </Pressable>
          </View>
        ) : locked ? (
          <AcceptOrLocked locked onAccept={onSend} label="" />
        ) : (
          <>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => offer > min && onChange(-step)}
                accessibilityRole="button"
                accessibilityLabel="قلّل"
                accessibilityState={{ disabled: offer <= min }}
                style={[styles.stepBtn, styles.minus, offer <= min && styles.dim]}>
                <AppText size={fontSize.h3} weight="extrabold" color={colors.primary}>
                  −
                </AppText>
              </Pressable>
              <AppText size={fontSize.h3} weight="extrabold" center style={styles.flex}>
                {money(offer)}
              </AppText>
              <Pressable
                onPress={() => offer < max && onChange(step)}
                accessibilityRole="button"
                accessibilityLabel="زوّد"
                accessibilityState={{ disabled: offer >= max }}
                style={[styles.stepBtn, styles.plus, offer >= max && styles.dim]}>
                <AppText size={fontSize.h3} weight="extrabold" color={colors.surface}>
                  +
                </AppText>
              </Pressable>
            </View>
            <AppText size={fontSize.xs} color={colors.textMuted} center>
              {`ليك ${money(netFor(order, offer))} بعد العمولة · السعر المسموح من ${money(min)} لـ ${money(max)}`}
            </AppText>
            <Button
              title={same ? `وافق على ${money(order.fee)} وابدأ` : `ابعت عرضك ${money(offer)}`}
              weight="extrabold"
              textSize={15}
              onPress={onSend}
              loading={busy}
              style={styles.send}
            />
          </>
        )}
      </View>
    </Card>
  );
}

export const nearbyCountLabel = (n: number) => `أوردرات جنبك (${ar(n)})`;

const styles = StyleSheet.create({
  waitHint: { flexShrink: 1, maxWidth: 170 },
  flex: { flex: 1 },
  startSelf: { alignSelf: 'flex-start' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  route: { flexDirection: 'row', gap: spacing.ml },
  rail: { alignItems: 'center', paddingTop: spacing.sm },
  ring: { width: 10, height: 10, borderRadius: 5, borderWidth: 3, borderColor: colors.primary },
  railLine: { flex: 1, width: 2, marginVertical: 3, backgroundColor: colors.border },
  dotEnd: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  routeTexts: { flex: 1, gap: spacing.md },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.ml, borderTopWidth: 1, borderTopColor: colors.dividerLight },
  accept: { height: 46, borderRadius: radii.md, paddingHorizontal: 22 },
  acceptSm: { height: 40, borderRadius: 10, paddingHorizontal: spacing.xxl },
  locked: { height: 46, paddingHorizontal: spacing.xxl, borderRadius: radii.md, backgroundColor: colors.disabledBg, justifyContent: 'center', alignItems: 'center' },
  lockedSm: { height: 40, paddingHorizontal: spacing.lg },
  offerBox: { gap: spacing.md, paddingTop: spacing.ml, borderTopWidth: 1, borderTopColor: colors.dividerLight },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBtn: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  minus: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  plus: { backgroundColor: colors.primary },
  dim: { opacity: 0.4 },
  send: { height: 46, borderRadius: radii.md },
  sent: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml, paddingVertical: spacing.ml, paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.primaryTint },
  sentDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  simple: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  simpleName: { marginTop: spacing.sm },
  simpleEnd: { alignItems: 'center', gap: spacing.sm },
});
