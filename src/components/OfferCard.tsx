import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { Offer } from '@/api/orders';
import { AppText, Avatar, Button, Card, LinkText, RatingMeta, StatusPill } from '@/components/ui';
import { courierView, ratingsText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';

type Props = {
  offer: Offer;
  /** the customer's current fee — an offer at that price shows "موافق على سعرك" */
  yourFee: number | null;
  /** "order anything": the order's places count (an offer with another count says so) */
  orderPlaces?: number | null;
  busy?: boolean;
  onAccept: () => void;
  onReject: () => void;
};

/** A courier's offer (11-Offers): avatar, rating, price, accept / reject. */
export function OfferCard({ offer, yourFee, orderPlaces, busy, onAccept, onReject }: Props) {
  const c = courierView(offer.courier);
  const places = offer.placesCount ?? null;
  const same = places == null && yourFee != null && offer.price === yourFee;
  return (
    <Card padding={spacing.xl} gap={spacing.lg}>
      <View style={styles.head}>
        <Avatar initial={c.initial} uri={c.photo} bg={c.avatarBg} fg={c.avatarFg} size={50} fontSize={20} />
        <View style={styles.flex}>
          <AppText size={fontSize.lg} weight="bold">
            {c.name}
          </AppText>
          <RatingMeta rating={c.rating} text={`${ratingsText(c.ratingCount)} · ${c.vehicle}`} />
          <LinkText weight="bold" size={fontSize.sm} style={styles.link} onPress={() => router.push({ pathname: '/courier-reviews', params: { courier: String(c.id) } })}>
            شوف التقييمات
          </LinkText>
        </View>
        <View style={styles.price}>
          <AppText size={fontSize.h2} weight="extrabold">
            {money(offer.price)}
          </AppText>
          <StatusPill
            compact
            size={11}
            label={places != null ? `${ar(places)} ${places === 1 ? 'مكان' : 'أماكن'} بدل ${ar(orderPlaces ?? 1)}` : same ? 'موافق على سعرك' : 'عرض سعر تاني'}
            tone={same ? 'success' : 'warning'}
          />
        </View>
      </View>
      {places != null ? (
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`المندوب شايف إن طلبك محتاج ${ar(places)} ${places === 1 ? 'مكان' : 'أماكن'}، فالتوصيل ${money(offer.price)}. لو وافقت، العدد ده بيتثبت ومبيتغيرش بعد كده`}
        </AppText>
      ) : null}
      <View style={styles.actions}>
        <Button
          title={`قبول بـ ${money(offer.price)}`}
          weight="extrabold"
          textSize={15}
          onPress={onAccept}
          loading={busy}
          style={[styles.btn, styles.accept]}
        />
        <Button
          variant="secondary"
          title="رفض"
          textSize={14}
          textColor={colors.textMuted}
          onPress={onReject}
          loading={busy}
          style={[styles.btn, styles.reject]}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  link: { alignSelf: 'flex-start' },
  price: { alignItems: 'flex-end', gap: spacing.xxs },
  actions: { flexDirection: 'row', gap: spacing.md },
  btn: { height: 46, borderRadius: radii.md, paddingHorizontal: spacing.md },
  accept: { flex: 2 },
  reject: { flex: 1 },
});
