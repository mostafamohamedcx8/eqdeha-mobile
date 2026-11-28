import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { PaymentMethod } from '@/api/orders';
import { HomeIcon } from '@/components/icons';
import { AppText, OptionButton } from '@/components/ui';
import { type DraftDropoff, hasPoint } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';

/** "كاش / تحويل للمندوب" two-choice grid (07, 08). */
export function PaymentChoice({ value, onChange }: { value: PaymentMethod; onChange: (v: PaymentMethod) => void }) {
  return (
    <View style={styles.grid}>
      <OptionButton size="sm" label="كاش" selected={value === 'cash'} onPress={() => onChange('cash')} />
      <OptionButton size="sm" label="تحويل للمندوب" selected={value === 'transfer'} onPress={() => onChange('transfer')} />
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
