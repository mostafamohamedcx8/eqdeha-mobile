import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { Shop } from '@/api/catalog';
import { ShopCard } from '@/components/ShopCard';
import { AppText, Button, ChipRow, FilterChip, LinkText, ScreenContainer, SearchInput, TopBar } from '@/components/ui';
import { useShops } from '@/features/shops/useShops';
import { MAX_SHOPS } from '@/features/orders/limits';
import { useCategories } from '@/store/categories';
import { useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { confirmAction, showErrorPopup } from '@/utils/alert';
import { ar } from '@/utils/format';
import { goBack } from '@/utils/nav';

/** `?categoryId=` from Home; anything else (or missing) = all categories. */
function parseCategoryId(v: string | undefined): number | undefined {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : undefined;
}

/**
 * 06-Shops, from GET /api/v1/shops, paged by 20. A category chip lists that category's shops; "الكل" lists
 * every active category. The search box matches part of the shop name or street (on the server).
 * Tapping a shop adds it to the order and opens 07-ShopOrder.
 * With `?pick=1` (from "ضيف محل تاني") it adds the shop and goes back.
 * With `?managed=1` (Home's "المطاعم والمشويات" card) it lists the restaurants (dashboard shops) only; the normal
 * list never shows them. While picking, both lists can be switched (a restaurant + ONE other shop per order).
 */
export default function ShopsScreen() {
  const params = useLocalSearchParams<{ categoryId?: string; pick?: string; managed?: string }>();
  const [categoryId, setCategoryId] = useState(() => parseCategoryId(params.categoryId));
  const [q, setQ] = useState('');
  const picking = params.pick === '1';
  const [managed, setManaged] = useState(params.managed === '1');

  const categories = useCategories((s) => s.items);
  const loadCategories = useCategories((s) => s.load);
  const shops = useShops({ categoryId: managed ? undefined : categoryId, q, managed });
  const draftShops = useOrderDraft((s) => s.shops);
  const addShop = useOrderDraft((s) => s.addShop);

  // Chips come from the same store as Home; refresh it when the screen is shown.
  useFocusEffect(
    useCallback(() => {
      loadCategories();
    }, [loadCategories]),
  );

  // Back on this screen (after placing / cancelling an order…) → reload so "في الأوردر" is current.
  // The first focus is skipped: useShops already loads on mount.
  const focused = useRef(false);
  const { reload } = shops;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );

  const colorOf = (shop: Shop) => categories?.find((c) => c.id === shop.categoryId)?.color;

  const open = (shop: Shop) => {
    const added = addShop(shop);
    if (added === 'full') {
      showErrorPopup(`أقصى حاجة ${ar(MAX_SHOPS)} محلات في نفس الأوردر`, 'مينفعش تضيف محل تاني');
      return;
    }
    if (added === 'pair' && !picking) {
      // just opening a shop (not adding one to the order): an unfinished order is still in the draft, and a
      // restaurant shares its order with ONE other shop only → offer to start a new order with this shop.
      const others = draftShops.map((d) => d.name).join('، ');
      confirmAction(
        'تبدأ أوردر جديد؟',
        `مع المطعم تقدر تطلب من محل واحد كمان بس. عندك أوردر مكملتوش فيه (${others})، تمسحه وتبدأ أوردر من ${shop.name}؟`,
        'ابدأ أوردر جديد',
        () => {
          useOrderDraft.setState({ shops: [] }); // only the shops: address, payment and the rest stay
          addShop(shop);
          router.push('/shop-order');
        },
      );
      return;
    }
    if (added === 'pair') {
      showErrorPopup('مع المطعم تقدر تضيف محل واحد بس في نفس الأوردر', 'مينفعش تضيف المحل ده');
      return;
    }
    if (picking) router.back();
    else router.push('/shop-order');
  };

  const filtered = (!managed && categoryId !== undefined) || q.trim() !== '';
  const title = picking ? 'ضيف محل للأوردر' : managed ? 'المطاعم والمشويات' : 'المحلات';

  return (
    <ScreenContainer
      statusBar="light"
      onEndReached={shops.loadMore}
      header={
        <>
          <TopBar title={title} onBack={() => goBack('/home')}>
            <SearchInput
              value={q}
              onChangeText={setQ}
              placeholder={managed ? 'دوّر باسم المطعم أو الشارع' : 'دوّر باسم المحل أو الشارع'}
            />
          </TopBar>
          {picking || !managed ? (
            <View style={styles.filters}>
              {picking ? (
                // adding a second shop: it may be a restaurant or a normal shop
                <ChipRow>
                  <FilterChip label="المحلات" selected={!managed} onPress={() => setManaged(false)} />
                  <FilterChip label="المطاعم والمشويات" selected={managed} onPress={() => setManaged(true)} />
                </ChipRow>
              ) : null}
              {!managed ? (
                <ChipRow>
                  <FilterChip label="الكل" selected={categoryId === undefined} onPress={() => setCategoryId(undefined)} />
                  {(categories ?? []).map((c) => (
                    <FilterChip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
                  ))}
                </ChipRow>
              ) : null}
            </View>
          ) : null}
        </>
      }
      contentStyle={styles.list}>
      {shops.items === null ? (
        shops.error ? (
          <View style={styles.empty}>
            <AppText size={fontSize.body} color={colors.textMuted} center>
              {shops.error}
            </AppText>
            <LinkText weight="bold" size={fontSize.body} onPress={shops.reload}>
              جرب تاني
            </LinkText>
          </View>
        ) : (
          // first load: grey cards in the list's shape
          <View style={styles.skeletons} accessibilityLabel="بنحمّل المحلات">
            {Array.from({ length: 5 }, (_, i) => (
              <View key={i} style={styles.skeleton} />
            ))}
          </View>
        )
      ) : (
        <>
          <View style={styles.countRow}>
            <AppText size={fontSize.body2} color={colors.textMuted}>
              {managed ? `${ar(shops.totalItems)} مطعم بيجهّز طلبك بنفسه` : `${ar(shops.totalItems)} محل في منطقتك`}
            </AppText>
            {shops.loading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          </View>
          {shops.items.map((s) => (
            <ShopCard
              key={s.id}
              shop={s}
              color={colorOf(s)}
              added={draftShops.some((d) => d.shopId === s.id)}
              onPress={() => open(s)}
            />
          ))}
          {shops.loadingMore ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          {shops.items.length === 0 && !shops.loading ? (
            <View style={styles.empty}>
              <AppText size={fontSize.lg} weight="bold" center>
                {filtered ? (managed ? 'مفيش مطاعم بالبحث ده' : 'مفيش محلات بالبحث ده') : managed ? 'لسه مفيش مطاعم' : 'لسه مفيش محلات'}
              </AppText>
              <AppText size={fontSize.body} color={colors.textMuted} center>
                {filtered
                  ? 'جرّب كلمة تانية من اسم المحل أو الشارع، أو اطلب أي حاجة والمندوب يدوّرلك'
                  : 'اطلب أي حاجة والمندوب يدوّرلك عليها'}
              </AppText>
              <Button title="اطلب أي حاجة" onPress={() => router.push('/any-order')} style={styles.emptyBtn} />
            </View>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  filters: {
    paddingTop: spacing.xl,
    paddingBottom: spacing.md + spacing.sm,
    gap: spacing.ml,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  list: { paddingTop: spacing.xl, paddingHorizontal: spacing.xxl, paddingBottom: spacing.s24, gap: spacing.ml },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  skeletons: { gap: spacing.ml },
  skeleton: { height: 88, borderRadius: radii.card, backgroundColor: colors.divider },
  more: { paddingVertical: spacing.lg },
  empty: { paddingVertical: 40, paddingHorizontal: spacing.xxl, gap: spacing.md, alignItems: 'center' },
  emptyBtn: { height: 44, marginTop: spacing.sm, borderRadius: 12 },
});
