import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { createShopsOrder, quoteShops, uploadVoiceNote } from '@/api/orders';
import { VoiceRecorder } from '@/components/VoiceNote';
import { PlusIcon, TrashIcon } from '@/components/icons';
import {
  AppText,
  Button,
  Card,
  Divider,
  FeeStepper,
  FooterBar,
  KeyValueRow,
  ScreenContainer,
  SectionTitle,
  TextArea,
  TopBar,
} from '@/components/ui';
import { dropoffFieldError, FEE_STEP, MAX_SHOPS, MAX_SHOPS_WITH_RESTAURANT } from '@/features/orders/limits';
import { hasPoint, toDropoffBody, useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money, moneyPlus } from '@/utils/format';
import { goBack } from '@/utils/nav';

import { DeliveryAddressRow, PaymentChoice } from '../components/OrderFormParts';
import { cartTotal, ProductPicker } from '../components/ProductPicker';

/** Order box placeholder (the backend has no per-shop example text). */
const ORDER_HINT = 'اكتب كل حاجة عايزها والكمية، مثلاً: ٢ لبن وكيس سكر';

/**
 * Server price and its parts: min = base + perExtra × extraShops; outside the service area max = min + outsideFee
 * (outsideKm × per-km fee) and the price is negotiable.
 */
type Price = {
  min: number;
  max: number;
  base: number;
  perExtra: number;
  extraShops: number;
  outsideKm: number;
  outsideKmFee: number;
  outsideFee: number;
  negotiable: boolean;
  /** EGP between two prices on the proposal stepper (server feeStep) */
  step: number;
};
/** Last quote answer, tagged with the shops + map point it was asked for; tooFar = DROPOFF_TOO_FAR. */
type Quote = { key: string; price: Price | null; error: string | null; tooFar: boolean };

/**
 * 07-ShopOrder: one box per shop (max 5). Price from POST /orders/quote: without a map point (or inside the
 * Ezbet Sekina circle) a fixed base fee; outside it the range [base, base + 5 ج per km] with a stepper for the
 * customer's proposal (couriers accept it or counter inside the range); too far (> max km) → can't order.
 * Order → POST /orders/shops (+ customerFee when negotiable). The address may be typed without the map.
 */
export default function ShopOrderScreen() {
  const draft = useOrderDraft();
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  // the server's complaint about an address; shown only while that same address is chosen
  const [addressComplaint, setAddressComplaint] = useState<{ about: unknown; message: string } | null>(null);
  const n = draft.shops.length;
  /** a restaurant (dashboard shop) is in the order: + ONE other shop at most; transfer = pay the restaurant for its food */
  const managed = draft.shops.some((s) => s.managed);
  const allManaged = n > 0 && draft.shops.every((s) => s.managed);
  const full = n >= (managed ? MAX_SHOPS_WITH_RESTAURANT : MAX_SHOPS);
  const shopKey = draft.shops.map((s) => s.shopId).join(',');
  const { delivery } = draft;
  const point = hasPoint(delivery) ? { lat: delivery.lat, lng: delivery.lng } : null;
  const quoteKey = `${shopKey}@${point ? `${point.lat},${point.lng}` : '-'}`;
  // only the answer for the shops + address on screen now counts
  const current = quote && quote.key === quoteKey ? quote : null;
  const price = current?.price ?? null;
  const priceError = current?.error ?? null;
  const tooFar = current?.tooFar ?? false;
  // my proposal (outside the area); a new range (address / shops changed) resets it to the new minimum
  const [proposal, setProposal] = useState<{ key: string; value: number } | null>(null);
  const offer = price?.negotiable ? (proposal && proposal.key === quoteKey ? proposal.value : price.min) : null;
  const changeOffer = (delta: number) => {
    if (!price || offer == null) return;
    setProposal({ key: quoteKey, value: Math.min(price.max, Math.max(price.min, offer + delta)) });
  };

  // Price from the server whenever the shops or the map point change.
  useEffect(() => {
    const ids = shopKey ? shopKey.split(',').map(Number) : [];
    if (!ids.length) return;
    let active = true;
    const [lat, lng] = quoteKey.split('@')[1].split(',').map(Number);
    quoteShops(ids, Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null)
      .then((q) => {
        if (!active) return;
        const price: Price = {
          min: q.minFee,
          max: q.maxFee,
          base: q.baseFee,
          perExtra: q.extraShopFee,
          extraShops: q.extraShops,
          outsideKm: q.outsideKm ?? 0,
          outsideKmFee: q.outsideKmFee ?? 0,
          outsideFee: q.outsideFee ?? 0,
          negotiable: q.priceType === 'negotiable',
          step: q.feeStep ?? FEE_STEP,
        };
        setQuote({ key: quoteKey, price, error: null, tooFar: false });
      })
      .catch((e) => {
        if (!active) return;
        setQuote({ key: quoteKey, price: null, error: errorMessage(e), tooFar: e instanceof ApiError && e.code === 'DROPOFF_TOO_FAR' });
      });
    return () => {
      active = false;
    };
  }, [shopKey, quoteKey]);

  const addressError =
    addressComplaint && addressComplaint.about === delivery ? addressComplaint.message : tooFar ? priceError : null;

  const order = async () => {
    setSubmitted(true);
    if (n === 0 || draft.shops.some((s) => !s.note.trim() && !s.voice && s.cart.length === 0) || !delivery || tooFar || sending) return;
    setSending(true);
    try {
      // recordings go up first; the order then points at them
      const stops = await Promise.all(
        draft.shops.map(async (s) => ({
          shopId: s.shopId,
          requestText: s.note.trim(),
          ...(s.cart.length ? { items: s.cart.map((l) => ({ productId: l.productId, quantity: l.qty })) } : {}),
          ...(s.voice ? { voiceNoteId: (await uploadVoiceNote(s.voice.uri, s.voice.durationSec)).id ?? undefined } : {}),
        })),
      );
      const created = await createShopsOrder({
        stops,
        dropoff: toDropoffBody(delivery),
        paymentMethod: draft.payment,
        ...(offer != null ? { customerFee: offer } : {}),
      });
      draft.reset();
      router.replace({ pathname: '/tracking', params: { id: String(created.id) } });
    } catch (e) {
      const fieldError = e instanceof ApiError ? dropoffFieldError(e.fieldErrors) : undefined;
      if (fieldError || (e instanceof ApiError && ['OUTSIDE_SERVICE_AREA', 'DROPOFF_TOO_FAR'].includes(e.code)))
        setAddressComplaint({ about: delivery, message: fieldError ?? errorMessage(e) });
      else showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const foodTotal = draft.shops.reduce((t, s) => t + cartTotal(s.cart), 0);
  const feeText = offer != null ? `${money(offer)} توصيل` : price ? `${money(price.min)} توصيل` : undefined;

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
          <Button title="اطلب دلوقتي" variant={tooFar ? 'disabled' : 'primary'} weight="extrabold" endText={feeText} onPress={order} loading={sending} />
        </FooterBar>
      }
      contentStyle={styles.body}>
      {draft.shops.map((d, i) => {
        const missing = submitted && !d.note.trim() && !d.voice && d.cart.length === 0;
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
            {d.managed ? (
              <>
                <View style={styles.managedNote}>
                  <AppText size={fontSize.sm} lineHeight={1.6} color={colors.warningText}>
                    المحل ده بيحضّر طلبك بنفسه: هيوافق ويقولك هيخلص إمتى، والمندوب يتحرك لما الأكل يقرب يجهز
                  </AppText>
                </View>
                <ProductPicker shopId={d.shopId} cart={d.cart} onQty={(p, q) => draft.setQty(d.shopId, p, q)} />
              </>
            ) : null}
            <TextArea
              value={d.note}
              onChangeText={(t) => draft.setShopNote(d.shopId, t)}
              placeholder={d.managed ? 'عايز حاجة مش في المنيو أو ملاحظة؟ اكتبها هنا (اختياري)' : ORDER_HINT}
              maxLength={500}
              accessibilityLabel={`عايز إيه من ${d.name}`}
              error={missing ? (d.managed ? 'اختار من المنيو أو اكتب عايز إيه' : 'اكتب أو سجّل عايز إيه من المحل ده') : null}
            />
            <VoiceRecorder
              value={d.voice ?? null}
              onChange={(v) => draft.setShopVoice(d.shopId, v)}
              label={`سجّل طلبك من ${d.name} صوت`}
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
          {managed ? 'مع المطعم تقدر تطلب من محل واحد كمان بس' : `وصلت لأقصى عدد (${ar(MAX_SHOPS)} محلات في الأوردر)`}
        </AppText>
      ) : (
        <Pressable
          onPress={() => router.push({ pathname: '/shops', params: { pick: '1' } })}
          accessibilityRole="button"
          style={styles.add}>
          <PlusIcon size={20} color={colors.primary} />
          <AppText size={fontSize.md} weight="bold" color={colors.primary}>
            {n === 0 ? 'اختار محل' : price ? `ضيف محل تاني (${moneyPlus(price.perExtra)})` : 'ضيف محل تاني'}
          </AppText>
        </Pressable>
      )}

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>توصل فين؟</SectionTitle>
        <DeliveryAddressRow
          address={delivery}
          textOnlyAllowed
          error={addressError ?? (submitted && !delivery ? 'اكتب عنوان التوصيل' : null)}
        />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هتدفع إزاي؟</SectionTitle>
        <PaymentChoice value={draft.payment} onChange={draft.setPayment} shop={allManaged} />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {managed && draft.payment === 'transfer'
            ? allManaged
              ? n > 1
                ? 'تحويل: كل مطعم يوافق هتحوّله تمن أكله على محفظته مباشرة، والمندوب ياخد منك التوصيل بس'
                : 'تحويل: بعد ما المحل يوافق هتحوّل تمن الأكل على محفظة المحل مباشرة، والمندوب ياخد منك التوصيل بس'
              : 'تحويل: تمن أكل المطعم بتحوّله على محفظة المطعم مباشرة، وتمن المحل التاني والتوصيل بتحوّلهم للمندوب'
            : 'وهتكسب نقاط على كل أوردر يتسلّم'}
        </AppText>
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>سعر التوصيل</SectionTitle>
        {price ? (
          <>
            <KeyValueRow label="أول محل" value={money(price.base)} color={colors.textMuted} />
            {price.extraShops > 0 ? (
              <KeyValueRow
                label={`محلات زيادة × ${ar(price.extraShops)} (${money(price.perExtra)} للمحل)`}
                value={moneyPlus(price.perExtra * price.extraShops)}
                color={colors.textMuted}
              />
            ) : null}
            {price.outsideKm > 0 ? (
              <KeyValueRow
                label={`مسافة برة عزبة سكينة (${ar(price.outsideKm)} كم × ${money(price.outsideKmFee)})`}
                value={moneyPlus(price.outsideFee)}
                color={colors.textMuted}
              />
            ) : null}
            <Divider />
            {price.negotiable && offer != null ? (
              <>
                <KeyValueRow
                  label="سعر التوصيل"
                  value={`من ${money(price.min)} لـ ${money(price.max)}`}
                  size={fontSize.lg}
                  weight="extrabold"
                />
                <AppText size={fontSize.body2} weight="bold">
                  اعرض سعرك
                </AppText>
                <FeeStepper value={offer} onChange={changeOffer} min={price.min} max={price.max} step={price.step} />
                <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
                  عنوانك برة المنطقة، فالمناديب ممكن يوافقوا على سعرك أو يعرضوا سعر تاني في نفس الحدود، وإنت تختار.
                </AppText>
              </>
            ) : (
              <KeyValueRow label="إجمالي التوصيل" value={money(price.min)} size={fontSize.lg} weight="extrabold" />
            )}
          </>
        ) : n > 0 && !priceError ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <AppText size={fontSize.body2} color={priceError ? colors.dangerText : colors.textMuted}>
            {priceError ?? 'اختار المحلات الأول'}
          </AppText>
        )}
        <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
          {managed && !allManaged
            ? 'المطعم بيسعّر أكله وهو بيوافق، وتمن المحل التاني بيظهرلك في فاتورته بعد ما المندوب يشتري.'
            : managed
            ? foodTotal > 0
              ? `تمن الأكل ${money(foodTotal)} حسب أسعار المحل (لو كتبت حاجة زيادة المحل هيسعّرها وهو بيوافق).`
              : 'المحل هيسعّر طلبك وهو بيوافق، وهتشوف الفاتورة قبل ما المندوب يتحرك.'
            : 'تمن الحاجات بيظهرلك في فاتورة كل محل بعد ما المندوب يشتري، ومعاها صورة الحاجة.'}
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
  managedNote: { backgroundColor: colors.warningBg, borderRadius: radii.md, padding: spacing.ml },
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
