import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { PaymentMethod } from '@/api/orders';
import { BagIcon, CheckIcon, HomeIcon, WalletIcon } from '@/components/icons';
import { AppText } from '@/components/ui';
import { type DraftDropoff, hasPoint } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';

/**
 * "كاش / تحويل" as two cards (07, 08): icon, title and who gets the money. `shop` = a dashboard shop order: the
 * transfer goes to the SHOP for the food (the courier only takes the delivery fee).
 */
export function PaymentChoice({ value, onChange, shop }: { value: PaymentMethod; onChange: (v: PaymentMethod) => void; shop?: boolean }) {
  const options: { id: PaymentMethod; title: string; sub: string; icon: (c: string) => React.ReactNode }[] = [
    { id: 'cash', title: 'كاش', sub: 'للمندوب وهو بيسلّمك', icon: (c) => <BagIcon size={22} color={c} /> },
    {
      id: 'transfer',
      title: shop ? 'تحويل للمحل' : 'تحويل للمندوب',
      sub: shop ? 'فودافون كاش أو إنستاباي' : 'على محفظة المندوب',
      icon: (c) => <WalletIcon size={22} color={c} />,
    },
  ];
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${o.title}، ${o.sub}`}
            style={[styles.pay, on ? styles.payOn : styles.payOff]}>
            {on ? (
              <View style={styles.payCheck}>
                <CheckIcon size={12} color={colors.textOnPrimary} strokeWidth={3} />
              </View>
            ) : null}
            <View style={[styles.payIcon, on && styles.payIconOn]}>{o.icon(on ? colors.textOnPrimary : colors.primary)}</View>
            <AppText size={fontSize.md} weight="extrabold" color={on ? colors.primary : colors.text} center>
              {o.title}
            </AppText>
            <AppText size={fontSize.xs} color={colors.textMuted} center>
              {o.sub}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "عمارة ١٢، الدور ٣، شقة ٥" */
export function addressDetails(a: DraftDropoff): string {
  return [a.building && `عمارة ${a.building}`, a.floor && `الدور ${a.floor}`, a.apartment && `شقة ${a.apartment}`]
    .filter(Boolean)
    .join('، ');
}

/**
 * Delivery address row → 09-MapPick (end point). Without an address it asks the customer to pick one.
 * `textOnlyAllowed`: the map screen also offers "type the address without the map"; `kind` = which order screen
 * opened it (shops / anything — the map screen goes back there).
 */
export function DeliveryAddressRow({
  address,
  compact,
  error,
  textOnlyAllowed,
  kind = 'shops',
}: {
  address: DraftDropoff | null;
  compact?: boolean;
  error?: string | null;
  textOnlyAllowed?: boolean;
  kind?: 'shops' | 'anything' | 'anywhere';
}) {
  // "from anywhere" always opens with its kind: the map screen then requires a map point (no typed-only address)
  const open = () =>
    router.push({ pathname: '/map-pick', params: textOnlyAllowed || kind === 'anywhere' ? { mode: 'end', kind } : { mode: 'end' } });
  const details = address ? [addressDetails(address), hasPoint(address) ? '' : 'من غير خريطة'].filter(Boolean).join(' · ') : '';
  return (
    <View style={styles.wrap}>
      <Pressable onPress={open} accessibilityRole="button" style={[styles.address, compact && styles.addressCompact, error ? styles.addressError : null]}>
        {compact ? null : (
          <View style={styles.homeIcon}>
            <HomeIcon size={20} color={colors.accentIcon} />
          </View>
        )}
        <View style={styles.flex}>
          <AppText size={fontSize.body} weight="bold">
            {address ? address.address : 'حدد مكان التوصيل'}
          </AppText>
          <AppText size={fontSize.sm} color={colors.textMuted} numberOfLines={1}>
            {address ? details || address.landmark : textOnlyAllowed ? 'على الخريطة أو اكتبه بإيدك' : 'اختار المكان على الخريطة'}
          </AppText>
        </View>
        <AppText size={compact ? fontSize.sm : fontSize.body2} weight="bold" color={colors.primary}>
          {address ? 'غيّر' : 'حدد'}
        </AppText>
      </Pressable>
      {error ? (
        <AppText size={fontSize.sm} color={colors.dangerText}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: spacing.xs },
  grid: { flexDirection: 'row', gap: spacing.md },
  pay: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: radii.input,
  },
  payOff: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  payOn: { backgroundColor: colors.primaryTint, borderWidth: 2, borderColor: colors.primary },
  payIcon: { width: 44, height: 44, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryTint, marginBottom: spacing.xs },
  payIconOn: { backgroundColor: colors.primary },
  payCheck: {
    position: 'absolute',
    top: spacing.md,
    start: spacing.md,
    width: 20,
    height: 20,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  address: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  addressCompact: { gap: spacing.ml, borderRadius: radii.md },
  addressError: { borderColor: colors.danger },
  homeIcon: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center' },
});
