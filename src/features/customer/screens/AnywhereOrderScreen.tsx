import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { createAnywhereOrder, quoteAnywhere, uploadVoiceNote } from '@/api/orders';
import { VoiceRecorder } from '@/components/VoiceNote';
import { PinIcon } from '@/components/icons';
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
import { dropoffFieldError, FEE_STEP } from '@/features/orders/limits';
import { hasPoint, toDropoffBody, useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';

import { DeliveryAddressRow, PaymentChoice } from '../components/OrderFormParts';

type Price = { min: number; max: number; km: number; negotiable: boolean; step: number };
/** Last quote answer, tagged with the two points it was asked for. */
type Quote = { key: string; price: Price | null; error: string | null };

/**
 * "اطلب أي حاجة من أي مكان" (type anywhere): what you want + where the courier BUYS it (a point on the map, plus the
 * detailed address there) + where to deliver it (also a point on the map — no typed-only address here). The server
 * measures the road km between the two points ONCE (Google driving distance, rounded up, at least 1 km); the fee is a
 * range of 6..8 EGP per km (server config). I propose a fee inside it (steps of the server's feeStep); couriers accept
 * or counter. "ابعت الطلب" stays grey (it only shows what's missing) until both points are set and priced.
 * Send → POST /orders/anywhere → tracking.
 */
export default function AnywhereOrderScreen() {
  const d = useOrderDraft();
  const { delivery, pickup } = d;
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ buy?: string; details?: string; dropoff?: string; wish?: string }>({});

  // both points are required: the buying point and a delivery address WITH its map point
  const dropoffPoint = hasPoint(delivery) ? { lat: delivery.lat, lng: delivery.lng } : null;
  const quoteKey = pickup && dropoffPoint ? `${pickup.lat},${pickup.lng}|${dropoffPoint.lat},${dropoffPoint.lng}` : '';

  // ---- price: from the server for these two points (the same code the order itself uses)
  const [quote, setQuote] = useState<Quote | null>(null);
  const current = quote && quote.key === quoteKey ? quote : null;
  const price = current?.price ?? null;
  const priceError = current?.error ?? null;
  useEffect(() => {
    if (!pickup || !dropoffPoint) return;
    let active = true;
    quoteAnywhere(pickup, dropoffPoint)
      .then((q) => {
        if (!active) return;
        setQuote({
          key: quoteKey,
          price: { min: q.minFee, max: q.maxFee, km: q.distanceKm ?? 1, negotiable: q.priceType === 'negotiable', step: q.feeStep ?? FEE_STEP },
          error: null,
        });
      })
      .catch((e) => active && setQuote({ key: quoteKey, price: null, error: errorMessage(e) }));
    return () => {
      active = false;
    };
    // the key says everything about the two points
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey]);

  // my proposal; a new range resets it to the new minimum
  const [proposal, setProposal] = useState<{ key: string; value: number } | null>(null);
  const offer = price?.negotiable ? (proposal && proposal.key === quoteKey ? proposal.value : price.min) : null;
  const changeOffer = (delta: number) => {
    if (!price || offer == null) return;
    setProposal({ key: quoteKey, value: Math.min(price.max, Math.max(price.min, offer + delta)) });
  };

  const wishError = fieldErrors.wish ?? (submitted && !d.wish.trim() && !d.wishVoice ? 'اكتب أو سجّل عايز إيه الأول' : null);
  const buyError = fieldErrors.buy ?? (submitted && !pickup ? 'حدد مكان الشراء على الخريطة' : null);
  const detailsError = fieldErrors.details ?? (submitted && !d.buyDetails.trim() ? 'اكتب العنوان بالتفصيل' : null);
  const dropoffError =
    fieldErrors.dropoff ??
    (delivery && !dropoffPoint ? 'حدد مكان التوصيل على الخريطة' : submitted && !delivery ? 'حدد مكان التوصيل على الخريطة' : null);

  const ready = pickup != null && dropoffPoint != null && price != null;
  const send = async () => {
    setSubmitted(true);
    setFieldErrors({});
    if ((!d.wish.trim() && !d.wishVoice) || !ready || !d.buyDetails.trim() || !delivery || sending) return;
    setSending(true);
    try {
      const voice = d.wishVoice ? await uploadVoiceNote(d.wishVoice.uri, d.wishVoice.durationSec) : null;
      const created = await createAnywhereOrder({
        description: d.wish.trim(),
        ...(voice?.id != null ? { voiceNoteId: voice.id } : {}),
        pickup: { lat: pickup.lat, lng: pickup.lng, details: d.buyDetails.trim() },
        dropoff: toDropoffBody(delivery),
        ...(offer != null ? { customerFee: offer } : {}),
        paymentMethod: d.payment,
      });
      d.reset();
      router.replace({ pathname: '/tracking', params: { id: String(created.id) } });
    } catch (e) {
      const f = e instanceof ApiError ? e.fieldErrors : {};
      const code = e instanceof ApiError ? e.code : '';
      const buy = f['pickup.lat'] ?? f['pickup.mode'] ?? f.pickup ?? (code === 'PICKUP_TOO_FAR' ? errorMessage(e) : undefined);
      const dropoff = dropoffFieldError(f);
      if (buy || dropoff || f['pickup.details'] || f.description) setFieldErrors({ buy, dropoff, details: f['pickup.details'], wish: f.description });
      else showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const feeText = offer != null ? `${money(offer)} توصيل` : price ? `${money(price.min)} توصيل` : undefined;

  return (
    <ScreenContainer
      statusBar="light"
      header={<TopBar title="اطلب أي حاجة من أي مكان" subtitle="اكتب عايز إيه ومنين، والمندوب يجيبهولك" onBack={() => goBack('/home')} />}
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button title="ابعت الطلب" variant={ready ? 'primary' : 'disabled'} weight="extrabold" endText={feeText} onPress={send} loading={sending} />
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
          placeholder="اكتب كل اللي محتاجه بالتفصيل، مثلاً: ٢ كشري كبير من أبو طارق"
          error={wishError}
        />
        <VoiceRecorder value={d.wishVoice} onChange={d.setWishVoice} />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هيشتريها منين؟</SectionTitle>
        <Pressable
          onPress={() => router.push({ pathname: '/map-pick', params: { mode: 'start', kind: 'anywhere' } })}
          accessibilityRole="button"
          style={[styles.chosen, buyError ? styles.errorBox : null]}>
          <PinIcon size={20} color={colors.accentIcon} />
          <View style={styles.flex}>
            <AppText size={fontSize.body} weight="bold">
              {pickup ? pickup.address || 'نقطة على الخريطة' : 'حدد مكان الشراء على الخريطة'}
            </AppText>
            <AppText size={fontSize.sm} color={colors.textMuted}>
              {pickup ? 'مكان الشراء متحدد على الخريطة' : 'حرّك الخريطة لحد المحل أو المكان'}
            </AppText>
          </View>
          <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
            {pickup ? 'غيّر' : 'حدد'}
          </AppText>
        </Pressable>
        {buyError ? (
          <AppText size={fontSize.sm} color={colors.dangerText}>
            {buyError}
          </AppText>
        ) : null}

        <TextField
          value={d.buyDetails}
          onChangeText={d.setBuyDetails}
          maxLength={255}
          accessibilityLabel="العنوان بالتفصيل"
          placeholder="العنوان بالتفصيل: اسم المحل والشارع والعمارة وعلامة مميزة"
          error={detailsError}
        />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>توصل فين؟</SectionTitle>
        <DeliveryAddressRow address={delivery} kind="anywhere" error={dropoffError} />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هتدفع إزاي؟</SectionTitle>
        <PaymentChoice value={d.payment} onChange={d.setPayment} />
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>سعر التوصيل</SectionTitle>
        {!quoteKey ? (
          <AppText size={fontSize.body2} color={colors.textMuted}>
            حدد مكان الشراء ومكان التوصيل على الخريطة، وإحنا نحسبلك السعر حسب المسافة
          </AppText>
        ) : price ? (
          <>
            <KeyValueRow label="المسافة بالعربية" value={`${ar(price.km)} كم`} />
            {price.negotiable && offer != null ? (
              <>
                <KeyValueRow label="سعر التوصيل" value={`من ${money(price.min)} لـ ${money(price.max)}`} size={fontSize.lg} weight="extrabold" />
                <Divider />
                <AppText size={fontSize.body2} weight="bold">
                  اعرض سعرك
                </AppText>
                <FeeStepper value={offer} onChange={changeOffer} min={price.min} max={price.max} step={price.step} />
                <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
                  المناديب ممكن يوافقوا على سعرك أو يعرضوا سعر تاني في نفس الحدود، وإنت تختار
                </AppText>
              </>
            ) : (
              <KeyValueRow label="إجمالي التوصيل" value={money(price.min)} size={fontSize.lg} weight="extrabold" />
            )}
          </>
        ) : priceError ? (
          <AppText size={fontSize.body2} color={colors.dangerText}>
            {priceError}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
        <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
          تمن الحاجات بيظهرلك في الفاتورة بعد ما المندوب يشتري
        </AppText>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.xxl, gap: spacing.lg },
  flex: { flex: 1 },
  chosen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.ml,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  errorBox: { borderColor: colors.dangerText },
});
