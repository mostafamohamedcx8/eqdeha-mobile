import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { createShopsOrder, quoteShops } from '@/api/orders';
import { PlusIcon, TrashIcon } from '@/components/icons';
import {
  AppText,
  Button,
  Card,
  Divider,
  FooterBar,
  KeyValueRow,
  ScreenContainer,
  SectionTitle,
  TextArea,
  TopBar,
} from '@/components/ui';
import { MAX_SHOPS } from '@/features/orders/limits';
import { useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money, moneyPlus } from '@/utils/format';
import { goBack } from '@/utils/nav';

import { DeliveryAddressRow, PaymentChoice } from '../components/OrderFormParts';

/** Order box placeholder (the backend has no per-shop example text). */
const ORDER_HINT = 'اكتب كل حاجة عايزها والكمية، مثلاً: ٢ لبن وكيس سكر';

/** Server price: total fee + the first shop's fee (to show "أول محل / محلات زيادة"). */
type Price = { total: number; base: number };
/** Last quote answer, tagged with the shops + address it was asked for. */
type Quote = { key: string; price: Price | null; error: string | null };

/** 07-ShopOrder: one box per shop (max 5). Fee from POST /orders/quote, order → POST /orders/shops. */
export default function ShopOrderScreen() {
  const draft = useOrderDraft();
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const n = draft.shops.length;
  const extra = Math.max(0, n - 1);
  const full = n >= MAX_SHOPS;
  const shopKey = draft.shops.map((s) => s.shopId).join(',');
  const { delivery } = draft;
  const quoteKey = shopKey && delivery ? `${shopKey}@${delivery.lat},${delivery.lng}` : '';
  // only the answer for what is on screen now counts
  const current = quote && quote.key === quoteKey ? quote : null;
  const price = current?.price ?? null;
  const priceError = current?.error ?? null;
  const perExtra = price && extra > 0 ? (price.total - price.base) / extra : null;

  // Fixed fee from the server whenever the shops or the address change.
  useEffect(() => {
    const ids = shopKey ? shopKey.split(',').map(Number) : [];
    if (!ids.length || !delivery) return;
    let active = true;
    const point = { lat: delivery.lat, lng: delivery.lng };
    Promise.all([quoteShops(ids, point), ids.length > 1 ? quoteShops([ids[0]], point) : null])
      .then(([all, first]) => {
        if (!active) return;
        setQuote({ key: quoteKey, price: { total: all.deliveryFee, base: first?.deliveryFee ?? all.deliveryFee }, error: null });
        setAddressError(null);
      })
      .catch((e) => {
        if (!active) return;
        setQuote({ key: quoteKey, price: null, error: errorMessage(e) });
        if (e instanceof ApiError && e.code === 'OUTSIDE_SERVICE_AREA') setAddressError(e.message);
      });
    return () => {
      active = false;
    };
  }, [shopKey, delivery, quoteKey]);

  const order = async () => {
    setSubmitted(true);
    if (n === 0 || draft.shops.some((s) => !s.note.trim()) || !delivery || sending) return;
    setSending(true);
    try {
      const created = await createShopsOrder({
        stops: draft.shops.map((s) => ({ shopId: s.shopId, requestText: s.note.trim() })),
        dropoff: {
          lat: delivery.lat,
          lng: delivery.lng,
          address: delivery.address,
          building: delivery.building || undefined,
          floor: delivery.floor || undefined,
          apartment: delivery.apartment || undefined,
          landmark: delivery.landmark || undefined,
        },
        paymentMethod: draft.payment,
      });
      draft.reset();
      router.replace({ pathname: '/tracking', params: { id: String(created.id) } });
    } catch (e) {
      if (e instanceof ApiError && (e.fieldErrors.dropoff || e.code === 'OUTSIDE_SERVICE_AREA')) setAddressError(e.fieldErrors.dropoff ?? e.message);
      else showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const feeText = price ? `${money(price.total)} توصيل` : undefined;

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title="طلبك من المحلات"
          subtitle={`${ar(n)} ${n === 1 ? 'محل' : 'محلات'} في نفس الأوردر`}
          onBack={() => goBack('/shops')}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button title="اطلب دلوقتي" weight="extrabold" endText={feeText} onPress={order} loading={sending} />
        </FooterBar>
      }
      contentStyle={styles.body}>
      {draft.shops.map((d, i) => {
        const missing = submitted && !d.note.trim();
        return (
          <Card key={d.shopId} padding={spacing.xl} gap={spacing.ml}>
            <View style={styles.shopHead}>
              <View style={styles.num}>
                <AppText size={fontSize.xl} weight="extrabold" color={colors.textOnPrimary}>
                  {ar(i + 1)}
                </AppText>
              </View>
              <View style={styles.flex}>
                <AppText size={fontSize.lg} weight="bold">
                  {d.name}
                </AppText>
                <AppText size={fontSize.sm} color={colors.textMuted}>
                  {`${d.categoryName} · ${d.street}`}
                </AppText>
              </View>
              {n > 1 ? (
                <Pressable
                  onPress={() => draft.removeShop(d.shopId)}
                  accessibilityRole="button"
                  accessibilityLabel="شيل المحل ده"
                  style={styles.remove}>
                  <TrashIcon size={18} color={colors.dangerText} />
                </Pressable>
              ) : null}
            </View>
            <TextArea
              value={d.note}
              onChangeText={(t) => draft.setShopNote(d.shopId, t)}
              placeholder={ORDER_HINT}
              maxLength={500}
              accessibilityLabel={`عايز إيه من ${d.name}`}
              error={missing ? 'اكتب عايز إيه من المحل ده' : null}
            />
          </Card>
        );
      })}

      {n === 0 ? (
        <Card padding={spacing.xl}>
          <AppText size={fontSize.body} color={colors.textMuted} center>
            {submitted ? 'لازم تختار محل واحد على الأقل' : 'لسه مختارتش محلات، اختار محل وابدأ طلبك'}
          </AppText>
        </Card>
      ) : null}

      {full ? (
        <AppText size={fontSize.body2} color={colors.textMuted} center>
          {`وصلت لأقصى عدد (${ar(MAX_SHOPS)} محلات في الأوردر)`}
        </AppText>
      ) : (
        <Pressable
          onPress={() => router.push({ pathname: '/shops', params: { pick: '1' } })}
          accessibilityRole="button"
          style={styles.add}>
          <PlusIcon size={20} color={colors.primary} />
          <AppText size={fontSize.md} weight="bold" color={colors.primary}>
            {n === 0 ? 'اختار محل' : perExtra ? `ضيف محل تاني (${moneyPlus(perExtra)})` : 'ضيف محل تاني'}
          </AppText>
        </Pressable>
      )}

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>توصل فين؟</SectionTitle>
        <DeliveryAddressRow
          address={delivery}
          error={addressError ?? (submitted && !delivery ? 'حدد مكان التوصيل على الخريطة' : null)}
        />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هتدفع إزاي؟</SectionTitle>
        <PaymentChoice value={draft.payment} onChange={draft.setPayment} />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          وهتكسب نقاط على كل أوردر يتسلّم
        </AppText>
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>سعر التوصيل</SectionTitle>
        {price ? (
          <>
            <KeyValueRow label="أول محل" value={money(price.base)} color={colors.textMuted} />
            {extra > 0 ? (
              <KeyValueRow label={`محلات زيادة × ${ar(extra)}`} value={moneyPlus(price.total - price.base)} color={colors.textMuted} />
            ) : null}
            <Divider />
            <KeyValueRow label="إجمالي التوصيل" value={money(price.total)} size={fontSize.lg} weight="extrabold" />
          </>
        ) : n > 0 && delivery && !priceError ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <AppText size={fontSize.body2} color={priceError ? colors.dangerText : colors.textMuted}>
            {priceError ?? (n === 0 ? 'اختار المحلات الأول' : 'حدد مكان التوصيل عشان نحسب السعر')}
          </AppText>
        )}
        <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
          تمن الحاجات بيظهرلك في فاتورة كل محل بعد ما المندوب يشتري، ومعاها صورة الحاجة.
        </AppText>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: spacing.xxl, gap: spacing.lg },
  shopHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  num: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  remove: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.dangerBg, alignItems: 'center', justifyContent: 'center' },
  add: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: radii.button,
  },
});
