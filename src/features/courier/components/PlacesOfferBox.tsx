import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { FeedItem } from '@/api/courier';
import { AppText, Button, FeeStepper } from '@/components/ui';
import { FEE_STEP } from '@/features/orders/limits';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';

type Props = {
  order: FeedItem;
  locked: boolean;
  busy?: boolean;
  /** send an offer "this needs `count` places" (price: outside only — inside the formula decides) */
  onSend: (count: number, price?: number) => void;
  onWithdraw: () => void;
};

const placesWord = (n: number) => `${ar(n)} ${n === 1 ? 'مكان' : 'أماكن'}`;

/**
 * "Order anything" feed card, BEFORE accepting: the courier either accepts the customer's places count (the card's own
 * button) or says the order needs another count → an offer the customer accepts or rejects. Inside the area the fee
 * for that count is the formula's (15 + 5 per extra place); outside it is a range (km frozen on the order).
 * Once the order is accepted nobody changes the count.
 */
export function PlacesOfferBox({ order, locked, busy, onSend, onWithdraw }: Props) {
  const pricing = order.placesPricing;
  const count = order.placesCount ?? 1;
  const [open, setOpen] = useState(false);
  const [newCount, setNewCount] = useState(Math.min(count + 1, pricing?.maxPlaces ?? count + 1));
  const [price, setPrice] = useState<number | null>(null);

  if (order.type !== 'anything' || !pricing) return null;
  const mine = order.myOffer;

  if (mine?.placesCount) {
    return (
      <View style={styles.box}>
        <AppText size={fontSize.body2} weight="bold" color={colors.primary} style={styles.flex}>
          {`عرضت ${placesWord(mine.placesCount)} بـ ${money(mine.price)}، مستني رد العميل`}
        </AppText>
        <Pressable onPress={onWithdraw} accessibilityRole="button" hitSlop={6} disabled={busy}>
          <AppText size={fontSize.sm} weight="bold" color={colors.dangerStrong}>
            اسحبه
          </AppText>
        </Pressable>
      </View>
    );
  }
  if (locked || mine) return null; // busy courier, or a plain price offer is pending (one offer at a time)

  if (!open) {
    return (
      <View style={styles.box}>
        <AppText size={fontSize.body2} color={colors.textMuted} style={styles.flex}>
          {`العميل حاطط ${placesWord(count)} · الطلب محتاج عدد تاني؟`}
        </AppText>
        <AppText size={fontSize.body2} weight="bold" color={colors.primary} onPress={() => setOpen(true)} accessibilityRole="button">
          عدّل العدد
        </AppText>
      </View>
    );
  }

  const km = order.outsideKm ?? 0;
  const min = pricing.baseFee + pricing.extraPlaceFee * (newCount - 1);
  const max = min + pricing.outsideKmFee * km;
  const negotiable = max > min;
  const chosen = negotiable ? Math.min(max, Math.max(min, price ?? min)) : min;
  const net = Math.round((chosen - (chosen * order.commissionRate) / 100) * 100) / 100;
  const same = newCount === count;

  return (
    <View style={[styles.box, styles.open]}>
      <AppText size={fontSize.body2} weight="bold">
        الطلب محتاج كام مكان؟
      </AppText>
      <FeeStepper
        value={newCount}
        onChange={(d) => {
          setNewCount((n) => Math.min(pricing.maxPlaces, Math.max(1, n + d)));
          setPrice(null); // the range changed → back to its minimum
        }}
        min={1}
        max={pricing.maxPlaces}
        step={1}
        unit={newCount === 1 ? 'مكان' : 'أماكن'}
        stepUnit="مكان"
      />
      {negotiable ? (
        <>
          <AppText size={fontSize.sm} color={colors.textMuted}>
            {`السعر لـ ${placesWord(newCount)} من ${money(min)} لـ ${money(max)} — اختار سعرك`}
          </AppText>
          <FeeStepper value={chosen} onChange={(d) => setPrice(Math.min(max, Math.max(min, chosen + d)))} min={min} max={max} step={order.feeStep ?? FEE_STEP} />
        </>
      ) : (
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`التوصيل لـ ${placesWord(newCount)} = ${money(min)}`}
        </AppText>
      )}
      <AppText size={fontSize.sm} color={colors.textMuted}>
        {`ليك ${money(net)} بعد العمولة · العميل يوافق أو يرفض، وبعد القبول العدد مبيتغيرش`}
      </AppText>
      <View style={styles.actions}>
        <Button
          title={same ? 'اختار عدد مختلف' : `ابعت للعميل: ${placesWord(newCount)} بـ ${money(chosen)}`}
          weight="extrabold"
          textSize={14}
          onPress={() => !same && onSend(newCount, negotiable ? chosen : undefined)}
          loading={busy}
          style={styles.flex}
        />
        <Button variant="secondary" title="رجوع" textSize={14} onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.ml,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  open: { flexDirection: 'column', alignItems: 'stretch' },
  actions: { flexDirection: 'row', gap: spacing.md },
});
