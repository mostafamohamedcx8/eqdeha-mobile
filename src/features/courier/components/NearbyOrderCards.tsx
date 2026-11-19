import { Pressable, StyleSheet, View } from 'react-native';

import type { FeedItem } from '@/api/courier';
import { AppText, Button, Card, StatusPill } from '@/components/ui';
import { shopsWord } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';

/* Cards of 26-CHome's feed, built from GET /courier/orders/available items. */

/** "١٫٢ كم" */
export const kmText = (v: number | null | undefined) => (v == null ? '' : `${ar(v.toFixed(1)).replace('.', '٫')} كم`);

/** ISO → "دلوقتي" / "من ٣ دقايق" / "من ساعة" */
export function agoText(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'دلوقتي';
  if (min === 1) return 'من دقيقة';
  if (min < 60) return `من ${ar(min)} ${min <= 10 ? 'دقايق' : 'دقيقة'}`;
  const h = Math.round(min / 60);
  return h === 1 ? 'من ساعة' : `من ${ar(h)} ساعات`;
}

const away = (o: FeedItem) => (o.distanceFromMeKm != null ? ` · على بعد ${kmText(o.distanceFromMeKm)}` : '');
const payText = (o: FeedItem) => (o.paymentMethod === 'transfer' ? 'الدفع تحويل' : 'الدفع كاش');
const share = (o: FeedItem) => Math.round((o.fee - o.myCommission) * 100) / 100;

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

function ClosedHint({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <AppText size={fontSize.sm} weight="semibold" color={colors.warningText}>
      المحل ممكن يكون مقفول دلوقتي
    </AppText>
  );
}

type CardProps = { order: FeedItem; locked: boolean; busy?: boolean; onAccept: () => void };

/** Fixed-price order from several shops, with the shops → drop-off route. */
export function FixedShopsCard({ order, locked, busy, onAccept }: CardProps) {
  const first = order.stops[0];
  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <View style={styles.head}>
        <StatusPill label="سعر ثابت · من المحلات" tone="primary" compact />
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
              {order.stops.map((s) => s.shopName).join(' + ')}
            </AppText>
            <AppText size={fontSize.sm} color={colors.textMuted}>
              {`${shopsWord(order.stops.length)} · ${first?.shopStreet ?? ''}${away(order)}`}
            </AppText>
            <ClosedHint show={order.closedWarning} />
          </View>
          <View>
            <AppText size={fontSize.body} weight="bold">
              {order.dropoffAddress}
            </AppText>
            <AppText size={fontSize.sm} color={colors.textMuted}>
              {payText(order)}
            </AppText>
          </View>
        </View>
      </View>
      <View style={styles.foot}>
        <View>
          <AppText size={fontSize.h3} weight="extrabold">
            {money(order.fee)}
          </AppText>
          <AppText size={fontSize.xs} color={colors.textMuted}>
            {`ليك ${money(share(order))} بعد العمولة`}
          </AppText>
        </View>
        <AcceptOrLocked locked={locked} busy={busy} onAccept={onAccept} label="اقبل وابدأ" />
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
          {`${s?.shopStreet ?? ''} ← ${order.dropoffAddress}${away(order)}`}
        </AppText>
        <ClosedHint show={order.closedWarning} />
      </View>
      <View style={styles.simpleEnd}>
        <AppText size={fontSize.h4} weight="extrabold">
          {money(order.fee)}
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
};

/** "Anything" order: customer's price + counter-offer stepper (− value +) inside the allowed range. */
export function AnythingCard({ order, offer, locked, busy, onChange, onSend, onWithdraw }: AnythingProps) {
  const same = offer === order.fee;
  const min = order.minFee ?? order.fee;
  const max = order.maxFee ?? order.fee;
  const mine = order.myOffer;
  const where = order.pickupAddress ? `من ${order.pickupAddress}` : 'من أي مكان قريب';
  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <View style={styles.head}>
        <StatusPill label={`العميل حاطط السعر · ${order.scope === 'inside' ? 'من جوه سكينة' : 'أي حاجة'}`} tone="warning" compact />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {agoText(order.createdAt)}
        </AppText>
      </View>
      <AppText size={fontSize.md} weight="bold" lineHeight={1.6}>
        {`"${order.description ?? ''}"`}
      </AppText>
      <AppText size={fontSize.sm} color={colors.textMuted}>
        {`${where} ← ${order.dropoffAddress}${order.distanceKm != null ? ` · ${kmText(order.distanceKm)}` : ''}${away(order)}`}
      </AppText>
      <View style={styles.offerBox}>
        <View style={styles.head}>
          <AppText size={fontSize.body2} color={colors.textMuted}>
            العميل عارض
          </AppText>
          <AppText size={fontSize.h4} weight="extrabold">
            {money(order.fee)}
          </AppText>
        </View>
        {mine ? (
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
                onPress={() => offer > min && onChange(-5)}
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
                onPress={() => offer < max && onChange(5)}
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
              {`السعر المسموح من ${money(min)} لـ ${money(max)}`}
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
