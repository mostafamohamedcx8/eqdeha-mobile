import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { PlaceSuggestion } from '@/api/places';
import { PinIcon } from '@/components/icons';
import { AppText, shadow } from '@/components/ui';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar } from '@/utils/format';

type Props = {
  items: PlaceSuggestion[];
  loading: boolean;
  onPick: (s: PlaceSuggestion) => void;
  /** Max height of the list = the space left between the search bar and the bottom sheet. Default 200. */
  maxHeight?: number;
};

/** "٨٫٧ كم" / "٣٥٠ م" */
function km(d: number | null): string | null {
  if (d == null) return null;
  if (d < 1) return `${ar(Math.max(10, Math.round((d * 1000) / 10) * 10))} م`;
  return `${ar(d.toFixed(1).replace('.', '٫'))} كم`;
}

/** The list under the map search box while typing (search-as-you-type). Nothing to show → nothing drawn. */
export function PlaceSuggestions({ items, loading, onPick, maxHeight = 200 }: Props) {
  if (!items.length && !loading) return null;
  return (
    <View style={[styles.card, shadow.card]}>
      {loading && !items.length ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        // capped + scrollable: the bottom sheet must never hide a row; taps work while the keyboard is open
        <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {items.map((s, i) => (
            <Pressable
              key={s.placeId}
              onPress={() => onPick(s)}
              accessibilityRole="button"
              accessibilityLabel={[s.title, s.subtitle].filter(Boolean).join('، ')}
              style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}>
              <View style={styles.icon}>
                <PinIcon size={18} color={colors.accentIcon} />
              </View>
              <View style={styles.flex}>
                <AppText size={fontSize.body2} weight="bold" numberOfLines={1}>
                  {s.title}
                </AppText>
                {s.subtitle ? (
                  <AppText size={fontSize.sm} color={colors.textMuted} numberOfLines={1}>
                    {s.subtitle}
                  </AppText>
                ) : null}
              </View>
              {km(s.distanceKm) ? (
                <AppText size={fontSize.sm} color={colors.textMuted}>
                  {km(s.distanceKm)}
                </AppText>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.input,
    overflow: 'hidden',
  },
  loading: { paddingVertical: spacing.lg, alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.ml,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  pressed: { backgroundColor: colors.background },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
