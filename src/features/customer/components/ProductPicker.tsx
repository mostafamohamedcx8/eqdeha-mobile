import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { getShop, type Product } from '@/api/catalog';
import { errorMessage } from '@/api/client';
import { fileUrl } from '@/api/config';
import { MinusIcon, PlusIcon } from '@/components/icons';
import { AppText, LinkText } from '@/components/ui';
import type { CartLine } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';

/** Total of a dashboard shop's cart (unit price × quantity). */
export const cartTotal = (cart: CartLine[]) => cart.reduce((s, l) => s + l.price * l.qty, 0);

/**
 * The products of a dashboard shop (GET /api/v1/shops/{id} → products) with − / + per product. The picked lines
 * become the shop's invoice at its own prices. Loaded fresh each time the order screen opens.
 */
export function ProductPicker({
  shopId,
  cart,
  onQty,
}: {
  shopId: number;
  cart: CartLine[];
  onQty: (p: { id: number; name: string; price: number }, qty: number) => void;
}) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getShop(shopId)
      .then((s) => {
        if (!active) return;
        setError(null);
        setProducts((s.products ?? []).filter((p) => p.isAvailable));
      })
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [shopId, attempt]);

  if (error)
    return (
      <View style={styles.center}>
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {error}
        </AppText>
        <LinkText weight="bold" size={fontSize.body} onPress={() => setAttempt((n) => n + 1)}>
          جرّب تاني
        </LinkText>
      </View>
    );
  if (!products) return <ActivityIndicator color={colors.primary} />;
  if (products.length === 0) return null;

  const qtyOf = (id: number) => cart.find((l) => l.productId === id)?.qty ?? 0;
  const total = cartTotal(cart);

  return (
    <View style={styles.list}>
      <AppText size={fontSize.body2} weight="bold">
        اختار من المنيو
      </AppText>
      {products.map((p) => {
        const q = qtyOf(p.id);
        const photo = fileUrl(p.photoUrl);
        return (
          <View key={p.id} style={[styles.row, q > 0 && styles.rowOn]}>
            {photo ? (
              <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" />
            ) : (
              <View style={[styles.photo, styles.noPhoto]}>
                <AppText size={fontSize.h4} weight="extrabold" color={colors.photoText}>
                  {p.name.slice(0, 1)}
                </AppText>
              </View>
            )}
            <View style={styles.flex}>
              <AppText size={fontSize.body} weight="bold" numberOfLines={2}>
                {p.name}
              </AppText>
              {p.description ? (
                <AppText size={fontSize.xs} color={colors.textMuted} numberOfLines={2}>
                  {p.description}
                </AppText>
              ) : null}
              <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
                {money(p.price)}
              </AppText>
            </View>
            {q === 0 ? (
              <Pressable
                onPress={() => onQty({ id: p.id, name: p.name, price: p.price }, 1)}
                accessibilityRole="button"
                accessibilityLabel={`ضيف ${p.name}`}
                style={[styles.btn, styles.btnAdd]}>
                <PlusIcon size={18} color={colors.textOnPrimary} />
              </Pressable>
            ) : (
              <View style={styles.stepper}>
                <Pressable
                  onPress={() => onQty({ id: p.id, name: p.name, price: p.price }, q + 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`زوّد ${p.name}`}
                  style={[styles.btn, styles.btnAdd]}>
                  <PlusIcon size={18} color={colors.textOnPrimary} />
                </Pressable>
                <AppText size={fontSize.md} weight="extrabold" style={styles.qty}>
                  {ar(q)}
                </AppText>
                <Pressable
                  onPress={() => onQty({ id: p.id, name: p.name, price: p.price }, q - 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`قلّل ${p.name}`}
                  style={[styles.btn, styles.btnLess]}>
                  <MinusIcon size={18} color={colors.primary} />
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
      {cart.length > 0 ? (
        <View style={styles.total}>
          <AppText size={fontSize.body} weight="bold">
            {`تمن الأكل (${ar(cart.reduce((s, l) => s + l.qty, 0))} صنف)`}
          </AppText>
          <AppText size={fontSize.md} weight="extrabold">
            {money(total)}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  center: { alignItems: 'center', gap: spacing.sm },
  list: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ml,
    padding: spacing.md,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  rowOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  photo: { width: 56, height: 56, borderRadius: radii.md },
  noPhoto: { backgroundColor: colors.photoBg, alignItems: 'center', justifyContent: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  qty: { minWidth: 22, textAlign: 'center' },
  btn: { width: 36, height: 36, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnAdd: { backgroundColor: colors.primary },
  btnLess: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
});
