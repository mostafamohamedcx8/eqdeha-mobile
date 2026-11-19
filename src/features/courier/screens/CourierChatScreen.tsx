import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { errorMessage } from '@/api/client';
import { giveBackOrder, type CourierOrder } from '@/api/courier';
import { CameraLensIcon, PhoneCallIcon, PinIcon } from '@/components/icons';
import { AppText, Avatar, BackButton, Button, ChatBubble, ChatComposer, FilterChip, Header, LinkText, ScreenContainer, useDesignInsets } from '@/components/ui';
import { courierStatusText, isBeforePickup, nextStep, PROGRESS_INDEX } from '@/features/courier/courierFlow';
import { idParam, useCourierOrder } from '@/features/courier/useCourierOrder';
import { orderLabel } from '@/features/orders/orderView';
import { chatRows, type ChatRow } from '@/features/chat/chatView';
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

const openMap = (lat: number, lng: number) =>
  Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`).catch(() => showErrorPopup('مش قادرين نفتح الخريطة من الجهاز ده.'));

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

  const step = nextStep(order, invoices);
  const progress = PROGRESS_INDEX[order.status] ?? 0;
  const rows = withPickupBanner(chatRows(chat.messages, chat.pending, myId, chat.otherReadUpTo), order);
  const newest = rows[rows.length - 1]?.message.id ?? '';
  const firstName = order.customer.name.split(' ')[0] ?? '';
  const share = Math.round((order.deliveryFee - order.commissionAmount) * 100) / 100;

  const runStep = async () => {
    if (step.kind !== 'call' || working) return;
    setWorking(true);
    try {
      setOrder(await step.run());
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
              <Pressable onPress={() => callPhone(order.customer.phone)} accessibilityRole="button" accessibilityLabel="اتصل بالعميل" style={styles.call}>
                <PhoneCallIcon size={20} color={colors.surface} />
              </Pressable>
              {isBeforePickup(order.status) ? (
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
          {askCancel && isBeforePickup(order.status) ? (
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
                router.push({ pathname: '/courier-invoice', params: { id: String(order.id), ...(step.stopId != null ? { stop: String(step.stopId) } : {}) } })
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
          order.stops.map((s) => (
            <AppText key={s.id} size={fontSize.body2} lineHeight={1.6}>
              <AppText size={fontSize.body2} weight="bold">{`${ar(s.seq)}. ${s.shopName}:`}</AppText>
              {` ${s.requestText}`}
            </AppText>
          ))
        ) : (
          <>
            <AppText size={fontSize.body2} lineHeight={1.6}>
              {order.description}
            </AppText>
            {order.pickup ? (
              <Pressable onPress={() => openMap(order.pickup!.lat, order.pickup!.lng)} accessibilityRole="button" style={styles.address}>
                <PinIcon size={18} color={colors.primary} />
                <AppText size={fontSize.body2} style={styles.flex}>
                  {`هتشتري من: ${order.pickup.address ?? 'المكان على الخريطة'}`}
                </AppText>
                <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
                  الخريطة
                </AppText>
              </Pressable>
            ) : null}
          </>
        )}
        <Pressable onPress={() => openMap(order.dropoff.lat, order.dropoff.lng)} accessibilityRole="button" style={styles.address}>
          <PinIcon size={18} color={colors.primary} />
          <AppText size={fontSize.body2} style={styles.flex}>
            {addressText(order)}
          </AppText>
          <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
            الخريطة
          </AppText>
        </Pressable>
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {`التوصيل ${money(order.deliveryFee)} · ليك ${money(share)} · الدفع ${order.paymentMethod === 'transfer' ? 'تحويل' : 'كاش'}`}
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
      {rows.map((r) => (
        <ChatBubble key={r.message.id} message={r.message} compact onRetry={r.pending ? () => chat.retry(r.pending!) : undefined} />
      ))}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
