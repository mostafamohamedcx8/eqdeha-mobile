import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { errorMessage } from '@/api/client';
import { giveBackOrder, type CourierOrder } from '@/api/courier';
import { CameraLensIcon, PhoneCallIcon, PinIcon } from '@/components/icons';
import { AppText, Avatar, BackButton, Button, ChatBubble, ChatComposer, FilterChip, Header, LinkText, ScreenContainer, useDesignInsets } from '@/components/ui';
import { requestText, ServerVoice } from '@/components/VoiceNote';
import { courierStatusText, isBeforePickup, isCourierActive, nextStep, nextStop, PROGRESS_INDEX, restaurantStops } from '@/features/courier/courierFlow';
import { idParam, useCourierOrder } from '@/features/courier/useCourierOrder';
import { orderLabel, timeText } from '@/features/orders/orderView';
import { FinalInvoiceChatCard } from '@/features/chat/FinalInvoiceChatCard';
import { chatRows, finalInvoiceKey, latestFinalLine, type ChatRow } from '@/features/chat/chatView';
import { useOrderChat } from '@/features/chat/useOrderChat';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { goBack, resetTo } from '@/utils/nav';
import { callPhone } from '@/utils/phone';


/** Reasons the courier can give when handing the order back (the backend requires one). */
const GIVE_BACK_REASONS = ['المحل مقفول', 'الحاجة مش موجودة', 'ظرف طارئ', 'العميل مش بيرد'];

/** "عمارة ١٢، الدور ٣، شقة ٥، جنب الصيدلية" */
function addressText(o: CourierOrder) {
  const d = o.dropoff;
  return [d.address, d.building && `عمارة ${d.building}`, d.floor && `الدور ${d.floor}`, d.apartment && `شقة ${d.apartment}`, d.landmark]
    .filter(Boolean)
    .join('، ');
}

/** The "you're free now" banner, placed in the conversation at the moment of pickup. */
function withPickupBanner(rows: ChatRow[], o: CourierOrder): ChatRow[] {
  if (!o.pickedUpAt) return rows;
  const banner: ChatRow = {
    at: o.pickedUpAt,
    message: { id: 'picked', from: 'system', variant: 'unlock', text: 'كده استلمت الحاجة: تقدر تقبل أوردر جديد، ومبقاش ينفع إلغاء من الطرفين' },
  };
  const i = rows.findIndex((r) => !r.pending && r.at > banner.at);
  return i < 0 ? [...rows, banner] : [...rows.slice(0, i), banner, ...rows.slice(i)];
}

const openUrl = (url: string) => Linking.openURL(url).catch(() => showErrorPopup('مش قادرين نفتح الخريطة من الجهاز ده.'));
const openMap = (lat: number, lng: number) => openUrl(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`);
/** Text-only address (no map point): let the maps app search the written address (free, no API key). */
const searchMap = (text: string) => openUrl(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`);

/** 27-CChat (`?id=`): the order's next step at the bottom, the customer's request + address, give back before pickup. */
export default function CourierChatScreen() {
  const inset = useDesignInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = idParam(params.id);
  const { order, invoices, error, gone, setOrder, reload } = useCourierOrder(id);
  const myId = useSession((st) => st.user?.id ?? null);
  const chat = useOrderChat(id, myId);
  const [draft, setDraft] = useState('');
  const lastKey = useRef('');
  const [askCancel, setAskCancel] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  /** the shop the courier picked to go to next (shops orders: any order, not the customer's) */
  const [chosenStop, setChosenStop] = useState<number | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  // The order ended under us (customer cancelled, support, delivered elsewhere) → back home.
  useEffect(() => {
    if (gone) showErrorPopup('الأوردر ده مبقاش معاك.', 'الأوردر اتقفل', () => resetTo('/courier-home'));
    else if (order?.status === 'cancelled')
      showErrorPopup(order.cancelReason ? `السبب: ${order.cancelReason}` : 'العميل لغى الأوردر.', 'الأوردر اتلغى', () => resetTo('/courier-home'));
  }, [gone, order?.status, order?.cancelReason]);

  if (id == null || !order) {
    return (
      <ScreenContainer
        statusBar="light"
        header={
          <Header paddingTop={48} paddingBottom={12} paddingHorizontal={spacing.xl} radius={0}>
            <BackButton onPress={() => goBack('/courier-home')} />
          </Header>
        }
        contentStyle={styles.list}>
        {error && !gone ? (
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error}
          </AppText>
        ) : id == null ? (
          <AppText size={fontSize.body} color={colors.textMuted} center>
            مفيش أوردر مفتوح.
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    );
  }

  const step = nextStep(order, invoices, chosenStop);
  // several shops, before pickup: the courier picks which one is next
  const canPickStop = order.type === 'shops' && order.stops.length > 1 && isBeforePickup(order.status);
  const current = canPickStop ? nextStop(order, invoices, chosenStop) : null;
  const invoicedStops = new Set(invoices.map((i) => i.stopId));
  const progress = PROGRESS_INDEX[order.status] ?? 0;
  const rows = withPickupBanner(chatRows(chat.messages, chat.pending, myId, chat.otherReadUpTo), order);
  const lastFinal = latestFinalLine(rows);
  const finalKey = finalInvoiceKey(rows);
  // invoice lines in the chat → the same invoice view the customer gets (photos, items, total)
  const openInvoice = (invoice: number) =>
    router.push({ pathname: '/courier-invoice-view', params: { id: String(order.id), invoice: String(invoice) } });
  const newest = rows[rows.length - 1]?.message.id ?? '';
  const firstName = order.customer.name.split(' ')[0] ?? '';
  const share = Math.round((order.deliveryFee - order.commissionAmount) * 100) / 100;
  // give the order back: only before MY first invoice (same limit as the customer's cancel); a restaurant's own
  // invoice doesn't count, so a restaurant-only order can be given back until pickup
  const restaurants = restaurantStops(order);
  const restaurantIds = new Set(restaurants.map((s) => s.id));
  const canGiveBack = isBeforePickup(order.status) && invoices.every((i) => i.stopId != null && restaurantIds.has(i.stopId));
  const shopBill = invoices.filter((i) => i.stopId != null && restaurantIds.has(i.stopId)).reduce((t, i) => t + i.total, 0);
  const restaurantNames = restaurants.map((s) => s.shopName).join(' و');
  const restaurantPaid = restaurants.length > 0 && restaurants.every((s) => (s.shop ?? order.shop)?.itemsPaidToShop);
  const otherShops = order.stops.filter((s) => !restaurantIds.has(s.id)).map((s) => s.shopName).join(' و');

  const runStep = () => (step.kind === 'call' ? runAction(step.run) : undefined);
  const runAction = async (fn: () => Promise<CourierOrder>) => {
    if (working) return;
    setWorking(true);
    try {
      setOrder(await fn());
      setChosenStop(null); // the arrival is now on the order
      reload();
    } catch (e) {
      showErrorPopup(errorMessage(e));
      reload();
    } finally {
      setWorking(false);
    }
  };

  const giveBack = async () => {
    if (!reason || working) return;
    setWorking(true);
    try {
      await giveBackOrder(order.id, reason);
      resetTo('/courier-home');
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <ScreenContainer
      statusBar="light"
      scrollRef={scroll}
      onContentSizeChange={() => {
        // follow new messages, but stay put when older ones are loaded on top
        if (newest !== lastKey.current) {
          lastKey.current = newest;
          scroll.current?.scrollToEnd({ animated: true });
        }
      }}
      header={
        <>
          <Header paddingTop={48} paddingBottom={12} paddingHorizontal={spacing.xl} radius={0} gap={spacing.ml}>
            <View style={styles.topRow}>
              <BackButton onPress={() => goBack('/courier-home')} />
              <Avatar initial={firstName.charAt(0)} size={42} fontSize={17} bg={colors.accentSoft} fg={colors.primary} />
              <View style={styles.flex}>
                <AppText size={fontSize.lg} weight="bold" color={colors.textOnPrimary}>
                  {`${firstName} – العميل`}
                </AppText>
                <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                  {chat.otherTyping ? 'بيكتب…' : `${orderLabel(order.orderNumber, order.id)} · ${courierStatusText(order, invoices)}`}
                </AppText>
              </View>
              {isCourierActive(order.status) && order.customer.phone ? (
                <Pressable onPress={() => callPhone(order.customer.phone!)} accessibilityRole="button" accessibilityLabel="اتصل بالعميل" style={styles.call}>
                  <PhoneCallIcon size={20} color={colors.surface} />
                </Pressable>
              ) : null}
              {canGiveBack ? (
                <Pressable onPress={() => setAskCancel(true)} accessibilityRole="button" style={styles.cancelBtn}>
                  <AppText size={fontSize.sm} weight="bold" color={colors.dangerSoft}>
                    إلغاء
                  </AppText>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.progress}>
              {[0, 1, 2, 3, 4].map((i) => (
                <View
                  key={i}
                  style={[styles.bar, { backgroundColor: i < progress ? colors.accent : i === progress ? colors.surface : colors.primaryLight }]}
                />
              ))}
            </View>
          </Header>
          {askCancel && canGiveBack ? (
            <View style={styles.confirm}>
              <AppText size={fontSize.body2} lineHeight={1.6} color={colors.dangerDeep}>
                متأكد إنك عايز تلغي؟ الأوردر هيرجع لباقي المناديب، والإلغاء بيتسجل عندك. اختار السبب:
              </AppText>
              <View style={styles.reasons}>
                {GIVE_BACK_REASONS.map((r) => (
                  <FilterChip key={r} variant="tag" label={r} selected={reason === r} onPress={() => setReason(r)} />
                ))}
              </View>
              <View style={styles.confirmRow}>
                <Button
                  variant={reason ? 'dangerSolid' : 'disabled'}
                  title="أيوه، الغي"
                  weight="bold"
                  textSize={14}
                  onPress={giveBack}
                  loading={working}
                  style={styles.confirmBtn}
                />
                <Button variant="secondary" title="لا، كمّل" textSize={14} onPress={() => setAskCancel(false)} style={styles.confirmBtn} />
              </View>
            </View>
          ) : null}
        </>
      }
      footer={
        <View style={[styles.actionBar, { paddingBottom: inset.bottom(26) }]}>
          {step.kind === 'invoice' ? (
            <Button
              title={step.label}
              weight="extrabold"
              textSize={15}
              icon={<CameraLensIcon size={20} color={colors.accentText} />}
              onPress={() =>
                router.push({
                  pathname: '/courier-invoice',
                  params: {
                    id: String(order.id),
                    ...(step.stopId != null ? { stop: String(step.stopId) } : {}),
                    ...(step.placeNo != null ? { place: String(step.placeNo) } : {}),
                  },
                })
              }
              style={styles.stepBtn}
            />
          ) : step.kind === 'deliver' ? (
            <Button
              variant="success"
              title={step.label}
              weight="extrabold"
              textSize={16}
              onPress={() => router.push({ pathname: '/courier-deliver', params: { id: String(order.id) } })}
              style={styles.stepBtn}
            />
          ) : step.kind === 'choose' ? (
            <View style={styles.choose}>
              <AppText size={fontSize.sm} weight="bold" color={colors.textMuted}>
                {step.label}
              </AppText>
              <View style={styles.chooseRow}>
                {step.stops.map((s) => (
                  <Button
                    key={s.id}
                    variant="teal"
                    title={`وصلت ${s.name}`}
                    weight="extrabold"
                    textSize={14}
                    onPress={() => runAction(s.run)}
                    style={styles.chooseBtn}
                  />
                ))}
              </View>
            </View>
          ) : step.kind === 'call' ? (
            <Button variant="teal" title={step.label} weight="extrabold" onPress={runStep} loading={working} style={styles.stepBtn} />
          ) : null}
          <ChatComposer
            compact
            placeholder="اكتب رسالة للعميل..."
            value={draft}
            onChangeText={(t) => {
              setDraft(t);
              if (t) chat.notifyTyping();
            }}
            onSend={() => {
              chat.sendText(draft);
              setDraft('');
            }}
            onImage={chat.sendImage}
          />
        </View>
      }
      contentStyle={styles.list}>
      <View style={styles.request}>
        <AppText size={fontSize.body2} weight="extrabold" color={colors.primary}>
          طلب العميل
        </AppText>
        {order.type === 'shops' ? (
          <>
            {order.shop ? (
              <View style={styles.shopNote}>
                <AppText size={fontSize.body2} weight="bold" lineHeight={1.6} color={colors.warningText}>
                  {restaurantPaid
                    ? `${restaurantNames || 'المحل'} جهّز الأكل والعميل دفع تمنه للمحل (${money(shopBill)}). استلمه بس${otherShops ? '' : '، وحصّل من العميل التوصيل'}.`
                    : `${restaurantNames || 'المحل'} جهّز الأكل وعمل الفاتورة (${money(shopBill)}). ادفعها للمحل كاش وانت بتستلم، وحصّلها من العميل مع التوصيل.`}
                  {otherShops ? ` وبعدها اشتري طلب ${otherShops} وارفع فاتورته زي العادي.` : ''}
                </AppText>
                {order.shop.readyAt ? (
                  <AppText size={fontSize.sm} color={colors.warningText}>
                    {`الأكل جاهز حوالي ${timeText(order.shop.readyAt)}`}
                  </AppText>
                ) : null}
              </View>
            ) : null}
            {canPickStop ? (
              <AppText size={fontSize.sm} color={colors.textMuted}>
                رتّب مشوارك زي ما يريحك: دوس على المحل اللي هتروحه الأول
              </AppText>
            ) : null}
            {order.stops.map((s) => {
              const done = invoicedStops.has(s.id);
              const isNext = current?.id === s.id;
              const tag = done ? '✓ اتعملت الفاتورة' : isNext ? (s.status === 'arrived' ? 'انت هنا' : 'المحل الجاي') : null;
              const text = (
                <AppText size={fontSize.body2} lineHeight={1.6} style={styles.flex}>
                  <AppText size={fontSize.body2} weight="bold">{`${ar(s.seq)}. ${s.shopName}:`}</AppText>
                  {` ${requestText(s.requestText, !!s.voiceNote)}`}
                </AppText>
              );
              const line = s.voiceNote ? (
                <View style={styles.voiceStop}>
                  {text}
                  <ServerVoice note={s.voiceNote} />
                </View>
              ) : (
                text
              );
              if (!canPickStop) return <View key={s.id}>{line}</View>;
              return (
                <Pressable
                  key={s.id}
                  disabled={done}
                  onPress={() => setChosenStop(s.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isNext, disabled: done }}
                  accessibilityLabel={`${s.shopName}${tag ? `، ${tag}` : ''}`}
                  style={[styles.stop, isNext && styles.stopNext, done && styles.stopDone]}>
                  {line}
                  {tag ? (
                    <AppText size={fontSize.sm} weight="bold" color={done ? colors.successText : colors.primary}>
                      {tag}
                    </AppText>
                  ) : null}
                </Pressable>
              );
            })}
          </>
        ) : (
          <>
            <AppText size={fontSize.body2} lineHeight={1.6}>
              {requestText(order.description, !!order.voiceNote)}
            </AppText>
            {order.voiceNote ? <ServerVoice note={order.voiceNote} /> : null}
            {order.pickup ? (
              // anything: text only; anywhere: a listed area (search it) or a map point (directions)
              <Pressable
                disabled={order.type !== 'anywhere'}
                onPress={() => {
                  const p = order.pickup;
                  if (!p) return;
                  if (p.lat != null && p.lng != null) openMap(p.lat, p.lng);
                  else searchMap([p.address, p.areaName, 'الإسكندرية'].filter(Boolean).join('، '));
                }}
                accessibilityRole="button"
                style={styles.address}>
                <PinIcon size={18} color={colors.primary} />
                <AppText size={fontSize.body2} style={styles.flex}>
                  {`هتشتري من: ${[order.pickup.areaName, order.pickup.address].filter(Boolean).join('، ') || '—'}`}
                </AppText>
                {order.type === 'anywhere' ? (
                  <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
                    {order.pickup.lat != null ? 'الخريطة' : 'دوّر عليه'}
                  </AppText>
                ) : null}
              </Pressable>
            ) : null}
            {(order.placesCount ?? 1) > 1 ? (
              <AppText size={fontSize.sm} color={colors.textMuted}>
                {`فاتورة لكل مكان: ${ar(new Set(invoices.map((i) => i.placeNo ?? 1)).size)} من ${ar(order.placesCount ?? 1)} اتعملت`}
              </AppText>
            ) : null}
          </>
        )}
        <Pressable
          onPress={() =>
            order.dropoff.lat != null && order.dropoff.lng != null
              ? openMap(order.dropoff.lat, order.dropoff.lng)
              : searchMap(order.dropoff.address)
          }
          accessibilityRole="button"
          style={styles.address}>
          <PinIcon size={18} color={colors.primary} />
          <AppText size={fontSize.body2} style={styles.flex}>
            {addressText(order)}
          </AppText>
          <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
            {order.dropoff.lat != null ? 'الخريطة' : 'دوّر عليه'}
          </AppText>
        </Pressable>
        {order.dropoff.lat == null ? (
          <AppText size={fontSize.sm} color={colors.warningText}>
            العميل كتب العنوان من غير خريطة، اسأله في الشات لو محتاج توصيف أكتر
          </AppText>
        ) : null}
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`التوصيل ${money(order.deliveryFee)} − عمولة ${money(order.commissionAmount)} = ليك ${money(share)} · الدفع ${order.paymentMethod === 'transfer' ? 'تحويل' : 'كاش'}`}
        </AppText>
      </View>
      {chat.hasMore ? (
        chat.loadingOlder ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <LinkText weight="bold" size={fontSize.body2} style={styles.older} onPress={chat.loadOlder}>
            رسايل أقدم
          </LinkText>
        )
      ) : null}
      {rows.map((r) =>
        r.message.link === 'final_invoice' ? (
          <FinalInvoiceChatCard
            key={r.message.id}
            orderId={order.id}
            text={r.message.text ?? ''}
            latest={r.message.id === lastFinal}
            refreshKey={finalKey}
            onOpenInvoice={openInvoice}
          />
        ) : (
          <ChatBubble
            key={r.message.id}
            message={r.message}
            compact
            onRetry={r.pending ? () => chat.retry(r.pending!) : undefined}
            onOpenInvoice={openInvoice}
          />
        ),
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  shopNote: { gap: spacing.xs, padding: spacing.ml, borderRadius: radii.md, backgroundColor: colors.warningBg },
  flex: { flex: 1 },
  voiceStop: { flex: 1, gap: spacing.sm },
  stop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border },
  stopNext: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primaryTint },
  stopDone: { opacity: 0.6 },
  choose: { gap: spacing.sm },
  chooseRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chooseBtn: { flexGrow: 1, minWidth: '45%' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  call: { width: 42, height: 42, borderRadius: radii.md, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { height: 42, paddingHorizontal: spacing.ml, borderRadius: radii.md, backgroundColor: colors.primaryLight, justifyContent: 'center' },
  progress: { flexDirection: 'row', gap: spacing.sm },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  confirm: {
    marginTop: spacing.ml,
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radii.input,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  confirmRow: { flexDirection: 'row', gap: spacing.md },
  confirmBtn: { flex: 1, height: 40, borderRadius: 10 },
  list: { padding: spacing.lg, gap: spacing.md },
  request: { gap: spacing.md, padding: spacing.lg, borderRadius: radii.button, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider },
  address: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.ml, borderRadius: 10, backgroundColor: colors.background },
  actionBar: { paddingTop: spacing.ml, paddingHorizontal: spacing.lg, gap: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.divider },
  stepBtn: { height: 50, borderRadius: radii.input },
  older: { alignSelf: 'center' },
});
