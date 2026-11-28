import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { uploadInvoice } from '@/api/courier';
import { ReceiptIcon } from '@/components/icons';
import { AppText, Button, Card, FieldError, FooterBar, PhotoPlaceholder, ScreenContainer, SectionTitle, TopBar } from '@/components/ui';
import { requestText, ServerVoice } from '@/components/VoiceNote';
import { idParam, useCourierOrder } from '@/features/courier/useCourierOrder';
import { orderLabel, placeName, timeText } from '@/features/orders/orderView';
import { colors, fonts, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { quietLocation } from '@/utils/location';
import { goBack } from '@/utils/nav';
import { pickImage } from '@/utils/pickImage';
import { onlyDigits } from '@/utils/validation';

type Row = { name: string; price: string; substitute: boolean };
/** The camera photo; lat/lng = where it was taken when the phone already knows it (info only). */
type Shot = { uri: string; takenAt: string; lat: number | null; lng: number | null };

const emptyRow = (): Row => ({ name: '', price: '', substitute: false });

/**
 * 28-CInvoice (`?id=<order>&stop=<stopId>`; no stop = the one invoice of an anything order): one camera photo of the
 * items with the shop, items and prices → POST /courier/orders/{id}/invoices. Sending the same stop again replaces
 * it. No location / time rule: the photo's GPS + time are attached when the phone has them (info only).
 */
export default function CourierInvoiceScreen() {
  const params = useLocalSearchParams<{ id?: string; stop?: string; place?: string }>();
  const id = idParam(params.id);
  const stopId = idParam(params.stop);
  const placeParam = idParam(params.place);
  const { order, invoices, error } = useCourierOrder(id, { poll: false });

  const [photo, setPhoto] = useState<Shot | null>(null);
  const [paper, setPaper] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  if (id == null || !order) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="الفاتورة" onBack={() => goBack('/courier-home')} paddingTop={48} />} contentStyle={styles.body}>
        {error ? (
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    );
  }

  const stop = order.stops.find((s) => s.id === stopId) ?? null;
  // anything orders: one invoice per place (1..placesCount)
  const places = order.type === 'anything' ? (order.placesCount ?? 1) : 1;
  const placeNo = order.type === 'anything' ? (placeParam ?? 1) : undefined;
  const previous = stop ? invoices.find((i) => i.stopId === stop.id) : invoices.find((i) => i.stopId == null && (i.placeNo ?? 1) === placeNo);
  // start from the invoice already sent for this stop (replacing it), else one empty row
  const shown = rows ?? (previous ? previous.items.map((i) => ({ name: i.name, price: String(i.price), substitute: i.isSubstitute })) : [emptyRow()]);
  // a row counts when it has a name; an empty price = 0 (free / nothing to pay). No rows = a 0 EGP invoice.
  const filled = shown.filter((r) => r.name.trim());
  const total = filled.reduce((s, r) => s + (Number(r.price) || 0), 0);
  const nameless = shown.some((r) => !r.name.trim() && Number(r.price) > 0);
  const itemsError = submitted && nameless ? 'اكتب اسم الصنف اللي ليه سعر' : null;
  const title = stop?.shopName ?? placeName(placeNo, places);
  const of = order.type === 'shops' ? order.stops.length : places;
  const back = () => goBack({ pathname: '/courier-chat', params: { id: String(order.id) } });

  const shoot = async () => {
    const uri = await pickImage({ source: 'camera' });
    if (!uri) return;
    const takenAt = new Date().toISOString();
    setPhoto({ uri, takenAt, lat: null, lng: null });
    // where it was taken, if the phone already knows (never blocks or asks)
    const at = await quietLocation();
    if (at) setPhoto((p) => (p && p.uri === uri ? { ...p, lat: at.lat, lng: at.lng } : p));
  };

  const setRow = (i: number, patch: Partial<Row>) => setRows(shown.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const send = async () => {
    setSubmitted(true);
    if (nameless || sending) return;
    setSending(true);
    try {
      await uploadInvoice(order.id, {
        stopId: stop?.id,
        placeNo,
        items: filled.map((r) => ({ name: r.name.trim(), price: Number(r.price) || 0, isSubstitute: r.substitute })),
        photoUri: photo?.uri ?? null,
        photoLat: photo?.lat ?? null,
        photoLng: photo?.lng ?? null,
        photoTakenAt: photo?.takenAt ?? null,
        receiptPhotoUri: paper,
      });
      router.back();
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title={`فاتورة ${title}`}
          titleSize={fontSize.h4}
          subtitle={of > 1 ? `${stop ? 'محل' : 'مكان'} ${ar(stop?.seq ?? placeNo ?? 1)} من ${ar(of)} · أوردر ${orderLabel(order.orderNumber, order.id)}` : `أوردر ${orderLabel(order.orderNumber, order.id)}`}
          onBack={back}
          paddingTop={48}
          paddingBottom={14}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={26}>
          <View style={styles.footer}>
            <Button
              title={`${previous ? 'ابعت الفاتورة الجديدة' : 'ابعت الفاتورة للعميل'} · ${money(total)}`}
              weight="extrabold"
              textSize={16}
              onPress={send}
              loading={sending}
              style={styles.sendBtn}
            />
            <AppText size={fontSize.xs} color={colors.textMuted} center>
              {previous ? 'الفاتورة دي هتحل محل اللي بعتها قبل كده' : 'بعد أول فاتورة العميل مايقدرش يلغي الأوردر'}
            </AppText>
          </View>
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.ml} gap={spacing.md}>
        {photo ? (
          <PhotoPlaceholder uri={photo.uri} height={150}>
            <View style={styles.stamp}>
              <AppText size={11} color={colors.surface}>
                {`✓ اتصورت · ${timeText(photo.takenAt)}`}
              </AppText>
            </View>
            <Pressable onPress={shoot} accessibilityRole="button" style={styles.reshoot}>
              <AppText size={fontSize.sm} weight="bold" color={colors.primary}>
                صوّر تاني
              </AppText>
            </Pressable>
          </PhotoPlaceholder>
        ) : (
          <>
            <View style={styles.viewfinder}>
              <View style={styles.frame}>
                <AppText size={fontSize.sm} color={colors.surface} center>
                  صوّر الحاجة مع المحل في صورة واحدة
                </AppText>
              </View>
              <Pressable onPress={shoot} accessibilityRole="button" accessibilityLabel="صوّر" style={styles.shutter} />
            </View>
            <AppText size={fontSize.sm} color={colors.textMuted} center>
              الصورة اختيارية، ولو هتصوّر بتتاخد من الكاميرا دلوقتي بس
            </AppText>
          </>
        )}
      </Card>

      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>اللي اشتريته وسعره</SectionTitle>
        <View style={styles.requested}>
          <AppText size={fontSize.sm} color={colors.textMuted}>
            {`العميل طالب: ${stop ? requestText(stop.requestText, !!stop.voiceNote) : requestText(order.description, !!order.voiceNote)}`}
          </AppText>
          {(stop ? stop.voiceNote : order.voiceNote) ? <ServerVoice note={(stop ? stop.voiceNote : order.voiceNote)!} tone="plain" /> : null}
        </View>
        {shown.map((r, i) => (
          <View key={i} style={styles.itemRow}>
            <TextInput
              value={r.name}
              onChangeText={(t) => setRow(i, { name: t.slice(0, 100) })}
              placeholder="الصنف"
              accessibilityLabel="الصنف"
              placeholderTextColor={colors.placeholder}
              style={[styles.input, styles.flex]}
            />
            <TextInput
              value={r.price ? ar(r.price) : ''}
              onChangeText={(t) => setRow(i, { price: onlyDigits(t).slice(0, 6) })}
              placeholder="السعر"
              accessibilityLabel="السعر"
              keyboardType="number-pad"
              placeholderTextColor={colors.placeholder}
              style={[styles.input, styles.price]}
            />
            <Pressable
              onPress={() => setRow(i, { substitute: !r.substitute })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: r.substitute }}
              accessibilityLabel="بديل"
              style={[styles.sub, r.substitute && styles.subOn]}>
              <AppText size={fontSize.xs} weight="bold" color={r.substitute ? colors.accentText : colors.textMuted}>
                بديل
              </AppText>
            </Pressable>
          </View>
        ))}
        {itemsError ? <FieldError message={itemsError} /> : null}
        {shown.length < 50 ? (
          <Pressable onPress={() => setRows([...shown, emptyRow()])} accessibilityRole="button" style={styles.addItem}>
            <AppText size={fontSize.body} weight="bold" color={colors.primary}>
              + ضيف صنف
            </AppText>
          </Pressable>
        ) : null}
        <View style={styles.total}>
          <AppText size={fontSize.xl} weight="extrabold">
            {stop ? 'إجمالي المحل' : 'الإجمالي'}
          </AppText>
          <AppText size={fontSize.xl} weight="extrabold">
            {money(total)}
          </AppText>
        </View>
      </Card>

      <Pressable
        onPress={async () => {
          const uri = await pickImage({ source: 'camera' });
          if (uri) setPaper(uri);
        }}
        accessibilityRole="button"
        style={styles.paper}>
        {paper ? <Image source={{ uri: paper }} style={styles.paperThumb} contentFit="cover" /> : <ReceiptIcon color={colors.textMuted} strokeWidth={1.8} />}
        <View style={styles.flex}>
          <AppText size={fontSize.body} weight="bold">
            {paper ? 'اتصورت الفاتورة الورقية' : 'صوّر الفاتورة الورقية'}
          </AppText>
          <AppText size={fontSize.sm} color={colors.textMuted}>
            {paper ? 'دوس عشان تصوّرها تاني' : 'اختياري، لو المحل اداك فاتورة'}
          </AppText>
        </View>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  body: { padding: spacing.lg, gap: spacing.lg },
  viewfinder: { height: 190, borderRadius: radii.input, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  viewfinderError: { borderWidth: 2, borderColor: colors.danger },
  frame: { width: 150, height: 110, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.surface, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', padding: spacing.sm },
  shutter: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surface,
    borderWidth: 5,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stamp: { position: 'absolute', bottom: 8, start: 8, paddingHorizontal: spacing.md, paddingVertical: 3, borderRadius: 8, backgroundColor: colors.text },
  // top-left (= end side in RTL)
  reshoot: { position: 'absolute', top: 8, end: 8, height: 30, paddingHorizontal: spacing.ml, borderRadius: 8, backgroundColor: colors.surface, justifyContent: 'center' },
  requested: { paddingVertical: spacing.md, paddingHorizontal: spacing.ml, borderRadius: 10, backgroundColor: colors.background, gap: spacing.sm },
  itemRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  input: {
    height: 44,
    paddingHorizontal: spacing.lg,
    paddingVertical: 0,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
  },
  price: { width: 76, textAlign: 'center', fontFamily: fonts.bold },
  sub: { height: 44, paddingHorizontal: spacing.sm, borderRadius: 10, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  subOn: { backgroundColor: colors.accentLight, borderColor: colors.accent },
  addItem: { height: 42, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  total: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.dividerLight },
  paper: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml, padding: spacing.lg, borderRadius: radii.input, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  paperThumb: { width: 22, height: 22, borderRadius: 4 },
  footer: { gap: spacing.sm },
  sendBtn: { height: 54 },
});
