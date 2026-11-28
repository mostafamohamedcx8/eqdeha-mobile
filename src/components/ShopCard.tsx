import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Shop } from '@/api/catalog';
import { fileUrl } from '@/api/config';
import { AppText, StatusPill, type PillTone } from '@/components/ui';
import { shopHoursText, shopInitial } from '@/features/shops/shopText';
import { colors, fontSize, radii, spacing } from '@/theme';
import { safeColor, tint } from '@/utils/color';

type Props = {
  shop: Shop;
  /** the shop's category color (#RRGGBB) — letter tile color */
  color?: string | null;
  onPress: () => void;
  added?: boolean;
};

/**
 * The shop's pill:
 * - "اتضاف" = picked for the order being written now (not placed yet);
 * - "في الأوردر" = part of one of my ACTIVE placed orders (the server's `activeOrderId`; finished / cancelled ones don't count);
 * - otherwise "مفتوح" / "مقفول".
 */
function statusOf(shop: Shop, added?: boolean): { label: string; tone: PillTone } {
  if (added) return { label: 'اتضاف', tone: 'primary' };
  if (shop.activeOrderId != null) return { label: 'في الأوردر', tone: 'warning' };
  return shop.openNow ? { label: 'مفتوح', tone: 'success' } : { label: 'مقفول', tone: 'danger' };
}

/** Shop row from 06-Shops: photo (or colored letter tile), name, category · street, hours, status pill (statusOf). */
export function ShopCard({ shop, color, onPress, added }: Props) {
  const fg = safeColor(color, colors.primary);
  const photo = fileUrl(shop.photoUrl);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={shop.name}
      style={({ pressed }) => [styles.card, !shop.openNow && styles.closed, pressed && styles.pressed]}>
      {photo ? (
        <Image source={{ uri: photo }} style={styles.tile} contentFit="cover" />
      ) : (
        <View style={[styles.tile, { backgroundColor: tint(fg) }]}>
          <AppText size={24} weight="extrabold" color={fg}>
            {shopInitial(shop.name)}
          </AppText>
        </View>
      )}
      <View style={styles.texts}>
        <AppText size={fontSize.lg} weight="bold" numberOfLines={1}>
          {shop.name}
        </AppText>
        <AppText size={fontSize.body2} color={colors.textMuted} numberOfLines={1}>
          {`${shop.categoryName} · ${shop.street}`}
        </AppText>
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {shopHoursText(shop)}
        </AppText>
      </View>
      <StatusPill {...statusOf(shop, added)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
  },
  closed: { opacity: 0.6 },
  pressed: { opacity: 0.85 },
  tile: { width: 56, height: 56, borderRadius: radii.button, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  texts: { flex: 1, minWidth: 0, gap: spacing.xxs },
});
