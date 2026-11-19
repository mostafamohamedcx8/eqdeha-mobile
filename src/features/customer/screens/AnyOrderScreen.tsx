import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { createAnythingOrder, quoteAnything } from '@/api/orders';
import { MapPinSolid, PinIcon } from '@/components/icons';
import { AppText, Button, Card, FeeStepper, FooterBar, ScreenContainer, SectionTitle, TextArea, TopBar } from '@/components/ui';
import { FEE_STEP } from '@/features/orders/limits';
import { useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';

import { DeliveryAddressRow, PaymentChoice } from '../components/OrderFormParts';

/** Dashed vertical line between the two route points. */
function DashedLine() {
  return (
    <View style={styles.dashes}>
      {Array.from({ length: 20 }, (_, i) => (
        <View key={i} style={styles.dash} />
      ))}
    </View>
  );
}

/** "١٢٫٥ كم" */
const km = (v: number) => `${ar(v.toFixed(1)).replace('.', '٫')} كم`;

/**
 * 08-AnyOrder: free-text order, pickup point (required by the backend), delivery point, offered fee inside the
 * server's range (GET /orders/anything/quote). `?scope=inside` = "من داخل سكينة" (pickup must be in the area),
 * `outside` (default) = "من أي مكان". Send → POST /orders/anything → 11-Offers.
 */
export default function AnyOrderScreen() {
  const params = useLocalSearchParams<{ scope?: string }>();
  const d = useOrderDraft();
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ pickup?: string; dropoff?: string; wish?: string }>({});
  const inside = d.scope === 'inside';
  const { pickup, delivery, setRange, setScope } = d;

  useEffect(() => {
    if (params.scope === 'inside' || params.scope === 'outside') setScope(params.scope);
  }, [params.scope, setScope]);

  // Fee range for these two points.
  useEffect(() => {
    if (!pickup || !delivery) {
      setRange(null);
      return;
    }
    let active = true;
    quoteAnything(pickup, delivery)
      .then((q) => {
        if (!active) return;
        setRange({ min: q.minFee, max: q.maxFee, distanceKm: q.distanceKm });
        setQuoteError(null);
      })
      .catch((e) => {
        if (!active) return;
        setRange(null);
        setQuoteError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [pickup, delivery, setRange]);

  const wishError = fieldErrors.wish ?? (submitted && !d.wish.trim() ? 'اكتب عايز إيه الأول' : null);
  const pickupError = fieldErrors.pickup ?? (submitted && !pickup ? 'حدد هيجيبها منين على الخريطة' : null);
  const dropoffError = fieldErrors.dropoff ?? (submitted && !delivery ? 'حدد مكان التوصيل على الخريطة' : null);

  const send = async () => {
    setSubmitted(true);
    setFieldErrors({});
    if (!d.wish.trim() || !pickup || !delivery || d.offer == null || sending) return;
    setSending(true);
    try {
      const created = await createAnythingOrder({
        scope: d.scope,
        description: d.wish.trim(),
        pickup: { lat: pickup.lat, lng: pickup.lng, address: pickup.address || undefined },
        dropoff: {
          lat: delivery.lat,
          lng: delivery.lng,
          address: delivery.address,
          building: delivery.building || undefined,
          floor: delivery.floor || undefined,
          apartment: delivery.apartment || undefined,
          landmark: delivery.landmark || undefined,
        },
        customerFee: d.offer,
        paymentMethod: d.payment,
      });
      d.reset();
      router.replace({ pathname: '/offers', params: { id: String(created.id) } });
    } catch (e) {
      const f = e instanceof ApiError ? e.fieldErrors : {};
      if (f.pickup || f.dropoff || f.description) setFieldErrors({ pickup: f.pickup, dropoff: f.dropoff, wish: f.description });
      else showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title="اطلب أي حاجة"
          subtitle={inside ? 'من داخل سكينة · اكتب، حدد المكان، واعرض سعرك' : 'من أي مكان · اكتب، حدد المكان، واعرض سعرك'}
          onBack={() => goBack('/home')}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button
            title="ابعت الطلب"
            weight="extrabold"
            endText={d.offer != null ? `${money(d.offer)} توصيل` : undefined}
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
      </Card>

      <Card padding={spacing.xl} gap={spacing.xs}>
        <View style={styles.leg}>
          <View style={styles.rail}>
            <View style={styles.ring} />
            <DashedLine />
          </View>
          <View style={[styles.flex, styles.legBody, styles.legPad]}>
            <SectionTitle>هيجيبها منين؟</SectionTitle>
            <Pressable
              onPress={() => router.push({ pathname: '/map-pick', params: { mode: 'start' } })}
              accessibilityRole="button"
              style={[styles.place, pickupError ? styles.placeError : null]}>
              <PinIcon size={18} color={colors.primary} />
              <AppText size={fontSize.body2} style={styles.flex} numberOfLines={1} color={pickup ? colors.text : colors.textMuted}>
                {pickup ? pickup.address : 'حدد مكان الشراء على الخريطة'}
              </AppText>
              <AppText size={fontSize.sm} weight="bold" color={colors.primary}>
                {pickup ? 'غيّر' : 'حدد'}
              </AppText>
            </Pressable>
            {pickupError ? (
              <AppText size={fontSize.sm} color={colors.dangerText}>
                {pickupError}
              </AppText>
            ) : (
              <AppText size={fontSize.sm} color={colors.textMuted}>
                {inside ? 'لازم يكون جوه عزبة سكينة' : 'أي مكان، والتوصيل جوه عزبة سكينة'}
              </AppText>
            )}
          </View>
        </View>
        <View style={styles.leg}>
          <View style={styles.pinRail}>
            <MapPinSolid />
          </View>
          <View style={[styles.flex, styles.legBody]}>
            <SectionTitle>توصل فين؟</SectionTitle>
            <DeliveryAddressRow address={delivery} compact error={dropoffError} />
          </View>
        </View>
      </Card>

      <Card padding={spacing.xl} gap={spacing.ml}>
        <View>
          <SectionTitle>سعر التوصيل اللي تعرضه</SectionTitle>
          <AppText size={fontSize.sm} lineHeight={1.6} color={quoteError ? colors.dangerText : colors.textMuted}>
            {quoteError ??
              (d.range
                ? `المسافة حوالي ${km(d.range.distanceKm)}، فالسعر من ${money(d.range.min)} لـ ${money(d.range.max)}. المندوب يقدر يوافق أو يرد عليك بسعر تاني.`
                : 'حدد مكان الشراء ومكان التوصيل عشان نحسبلك السعر المسموح.')}
          </AppText>
        </View>
        {d.range && d.offer != null ? (
          <FeeStepper value={d.offer} onChange={d.changeOffer} min={d.range.min} max={d.range.max} step={FEE_STEP} />
        ) : pickup && delivery && !quoteError ? (
          <ActivityIndicator color={colors.primary} />
        ) : null}
      </Card>

      <Card padding={spacing.xl} gap={spacing.md}>
        <SectionTitle>هتدفع إزاي؟</SectionTitle>
        <PaymentChoice value={d.payment} onChange={d.setPayment} />
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: spacing.xxl, gap: spacing.lg },
  leg: { flexDirection: 'row', gap: spacing.lg },
  legBody: { gap: spacing.md },
  legPad: { paddingBottom: spacing.lg },
  rail: { alignItems: 'center', paddingTop: spacing.xl, width: 16 },
  ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: colors.primary, backgroundColor: colors.surface },
  dashes: { flex: 1, width: 2, marginVertical: spacing.xs, overflow: 'hidden', gap: 4 },
  dash: { width: 2, height: 4, backgroundColor: colors.border },
  pinRail: { paddingTop: spacing.ml, width: 16, alignItems: 'center' },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ml,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  placeError: { borderColor: colors.danger },
});
