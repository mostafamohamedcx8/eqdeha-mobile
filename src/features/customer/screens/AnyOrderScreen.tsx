import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { createAnythingOrder, quoteAnything, uploadVoiceNote } from '@/api/orders';
import { VoiceRecorder } from '@/components/VoiceNote';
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
  TextField,
  TopBar,
} from '@/components/ui';
import { dropoffFieldError, FEE_STEP, MAX_SHOPS } from '@/features/orders/limits';
import { hasPoint, toDropoffBody, useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money, moneyPlus } from '@/utils/format';
import { goBack } from '@/utils/nav';

import { DeliveryAddressRow, PaymentChoice } from '../components/OrderFormParts';

/** Server price: min = base + perExtra × extraPlaces; outside the area max = min + outsideFee (negotiable). */
type Price = {
  min: number;
  max: number;
  base: number;
  perExtra: number;
  extraPlaces: number;
  outsideKm: number;
  outsideKmFee: number;
  outsideFee: number;
  negotiable: boolean;
  /** EGP between two prices on the proposal stepper (server feeStep) */
  step: number;
};
/** Last quote answer, tagged with the places count + map point it was asked for; tooFar = DROPOFF_TOO_FAR. */
type Quote = { key: string; price: Price | null; error: string | null; tooFar: boolean };

/**
 * 08-AnyOrder: what you want, from how many places (stepper ≥ 1 — 15 ج the first + 5 ج each extra), where to buy
 * (text only, no map), and the delivery exactly like 07-ShopOrder: inside Ezbet Sekina / typed address → fixed
 * price; outside → range + my proposal (stepper); too far → can't order. The courier may later correct the count
 * (I accept or reject on tracking). `?scope=inside|outside` (home buttons) is kept as info.
 * Send → POST /orders/anything → tracking (negotiable orders go on to 11-Offers).
 */
export default function AnyOrderScreen() {
  const params = useLocalSearchParams<{ scope?: string }>();
  const d = useOrderDraft();
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ pickup?: string; dropoff?: string; wish?: string; places?: string }>({});
  const { delivery, places, setScope } = d;

  useEffect(() => {
    if (params.scope === 'inside' || params.scope === 'outside') setScope(params.scope);
  }, [params.scope, setScope]);

  const point = hasPoint(delivery) ? { lat: delivery.lat, lng: delivery.lng } : null;
  const quoteKey = `${places}@${point ? `${point.lat},${point.lng}` : '-'}`;
  const current = quote && quote.key === quoteKey ? quote : null;
  const price = current?.price ?? null;
  const priceError = current?.error ?? null;
  const tooFar = current?.tooFar ?? false;
  // my proposal (outside the area); a new range (places / address changed) resets it to the new minimum
  const [proposal, setProposal] = useState<{ key: string; value: number } | null>(null);
  const offer = price?.negotiable ? (proposal && proposal.key === quoteKey ? proposal.value : price.min) : null;
  const changeOffer = (delta: number) => {
    if (!price || offer == null) return;
    setProposal({ key: quoteKey, value: Math.min(price.max, Math.max(price.min, offer + delta)) });
  };

  // Price from the server whenever the places count or the map point change.
  useEffect(() => {
    let active = true;
    const [count, at] = quoteKey.split('@');
    const [lat, lng] = at.split(',').map(Number);
    quoteAnything(Number(count), Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null)
      .then((q) => {
        if (!active) return;
        const price: Price = {
          min: q.minFee,
          max: q.maxFee,
          base: q.baseFee,
          perExtra: q.extraShopFee,
          extraPlaces: q.extraShops,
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
  }, [quoteKey]);

  const wishError = fieldErrors.wish ?? (submitted && !d.wish.trim() && !d.wishVoice ? 'اكتب أو سجّل عايز إيه الأول' : null);
  const pickupError = fieldErrors.pickup ?? (submitted && !d.pickupText.trim() ? 'اكتب هيشتريها منين' : null);
  const dropoffError = fieldErrors.dropoff ?? (tooFar ? priceError : submitted && !delivery ? 'اكتب عنوان التوصيل' : null);

  const send = async () => {
    setSubmitted(true);
    setFieldErrors({});
    if ((!d.wish.trim() && !d.wishVoice) || !d.pickupText.trim() || !delivery || tooFar || sending) return;
    setSending(true);
    try {
      const voice = d.wishVoice ? await uploadVoiceNote(d.wishVoice.uri, d.wishVoice.durationSec) : null;
      const created = await createAnythingOrder({
        scope: d.scope,
        description: d.wish.trim(),
        ...(voice?.id != null ? { voiceNoteId: voice.id } : {}),
        placesCount: places,
        pickupAddress: d.pickupText.trim(),
        dropoff: toDropoffBody(delivery),
        ...(offer != null ? { customerFee: offer } : {}),
        paymentMethod: d.payment,
      });
      d.reset();
      router.replace({ pathname: '/tracking', params: { id: String(created.id) } });
    } catch (e) {
      const f = e instanceof ApiError ? e.fieldErrors : {};
      const dropoff = dropoffFieldError(f) ?? (e instanceof ApiError && e.code === 'DROPOFF_TOO_FAR' ? e.message : undefined);
      if (f.pickupAddress || dropoff || f.description || f.placesCount)
        setFieldErrors({ pickup: f.pickupAddress, dropoff, wish: f.description, places: f.placesCount });
      else showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const feeText = offer != null ? `${money(offer)} توصيل` : price ? `${money(price.min)} توصيل` : undefined;

  return (
    <ScreenContainer
      statusBar="light"
      header={<TopBar title="اطلب أي حاجة" subtitle="اكتب عايز إيه ومن كام مكان، وإحنا نحسب التوصيل" onBack={() => goBack('/home')} />}
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button
            title="ابعت الطلب"
            variant={tooFar ? 'disabled' : 'primary'}
            weight="extrabold"
            endText={feeText}
            onPress={send}
            loading={sending}
          />
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>عايز إيه؟</SectionTitle>
        <TextArea
          rows={4}
          value={d.wish}
          onChangeText={d.setWish}
          maxLength={500}
          accessibilityLabel="عايز إيه؟"
          placeholder="اكتب كل اللي محتاجه بالتفصيل، مثلاً: علبة سجاير وكيس شيبسي وزجاجة مية كبيرة، أو هات الشنطة من عند البواب"
          error={wishError}
        />
        <VoiceRecorder value={d.wishVoice} onChange={d.setWishVoice} />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هيشتري من كام مكان؟</SectionTitle>
        <FeeStepper
          value={places}
          onChange={(delta) => d.setPlaces(Math.min(MAX_SHOPS, places + delta))}
          min={1}
          max={MAX_SHOPS}
          step={1}
          unit={places === 1 ? 'مكان' : 'أماكن'}
          stepUnit="مكان"
        />
        <AppText size={fontSize.sm} color={fieldErrors.places ? colors.dangerText : colors.textMuted}>
          {fieldErrors.places ?? 'لو المندوب لقى إن العدد مختلف هيبعتلك تعديل وإنت توافق أو ترفض'}
        </AppText>
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هيشتريها منين؟</SectionTitle>
        <TextField
          value={d.pickupText}
          onChangeText={d.setPickupText}
          maxLength={255}
          accessibilityLabel="هيشتريها منين؟"
          placeholder="العنوان بالتفصيل، مثلاً: صيدلية الشفاء، ش. النصر جنب البنك"
          error={pickupError}
        />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>توصل فين؟</SectionTitle>
        <DeliveryAddressRow address={delivery} textOnlyAllowed kind="anything" error={dropoffError} />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هتدفع إزاي؟</SectionTitle>
        <PaymentChoice value={d.payment} onChange={d.setPayment} />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>سعر التوصيل</SectionTitle>
        {price ? (
          <>
            <KeyValueRow label="أول مكان" value={money(price.base)} color={colors.textMuted} />
            {price.extraPlaces > 0 ? (
              <KeyValueRow
                label={`أماكن زيادة × ${ar(price.extraPlaces)} (${money(price.perExtra)} للمكان)`}
                value={moneyPlus(price.perExtra * price.extraPlaces)}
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
                <KeyValueRow label="سعر التوصيل" value={`من ${money(price.min)} لـ ${money(price.max)}`} size={fontSize.lg} weight="extrabold" />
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
        ) : priceError && !tooFar ? (
          <AppText size={fontSize.body2} color={colors.dangerText}>
            {priceError}
          </AppText>
        ) : tooFar ? null : (
          <ActivityIndicator color={colors.primary} />
        )}
        <View>
          <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
            تمن الحاجات بيظهرلك في الفاتورة بعد ما المندوب يشتري، ومعاها صورة الحاجة.
          </AppText>
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.xxl, gap: spacing.lg },
});
