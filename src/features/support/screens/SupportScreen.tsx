import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { getMyOrders, type CustomerOrder } from '@/api/orders';
import { listTickets, type SupportTicket } from '@/api/support';
import { ChatIcon, ChevronLeftIcon, PhoneCallIcon } from '@/components/icons';
import { callSupport, useSupportPhone } from '@/components/SupportCallButton';
import { AppText, Card, ScreenContainer, SectionTitle, StatusPill, TopBar } from '@/components/ui';
import { orderLabel, whenText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { goBack } from '@/utils/nav';

import { canComplainAbout, orderTitle, problemLabel, TICKET_STATUS } from '../supportView';

/**
 * "كلّم الدعم (شكاوى ومساعدة)": call support, or write to them about one of my orders (a complaint = a chat with
 * support, answered from the dashboard). Below: my earlier conversations.
 */
export default function SupportScreen() {
  const phone = useSupportPhone();
  const [picking, setPicking] = useState(false);
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([listTickets(0, 30), getMyOrders({ size: 30 })])
        .then(([t, o]) => {
          if (!active) return;
          setTickets(t.items);
          setOrders(o.items.filter(canComplainAbout));
          setError(null);
        })
        .catch((e) => active && setError(errorMessage(e)));
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <ScreenContainer
      statusBar="light"
      header={<TopBar title="كلّم الدعم" subtitle="شكاوى ومساعدة" onBack={() => goBack('/account')} />}
      contentStyle={styles.body}>
      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>تحب تكلمنا إزاي؟</SectionTitle>
        <Choice
          icon={<ChatIcon size={22} color={colors.primary} />}
          title="ابعت رسالة للدعم على أوردر"
          hint="اختار الأوردر واكتب المشكلة، والدعم هيرد عليك هنا"
          selected={picking}
          onPress={() => setPicking((p) => !p)}
        />
        <Choice
          icon={<PhoneCallIcon size={22} color={colors.success} />}
          title="اتصل بالدعم"
          hint={phone ? `مكالمة عادية على ${phone}` : 'مكالمة عادية'}
          onPress={() => callSupport(phone)}
        />
      </Card>

      {picking ? (
        <Card padding={spacing.xl} gap={spacing.md}>
          <SectionTitle>المشكلة في أنهي أوردر؟</SectionTitle>
          {orders === null ? (
            <ActivityIndicator color={colors.primary} />
          ) : orders.length === 0 ? (
            <AppText size={fontSize.body2} color={colors.textMuted}>
              مفيش أوردرات تقدر تشتكي عليها دلوقتي. الشكوى بتكون على أوردر شغال، أو اتسلّم من أقل من يومين. لو المشكلة في حاجة تانية اتصل بالدعم.
            </AppText>
          ) : (
            orders.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => router.push({ pathname: '/support-new', params: { order: String(o.id) } })}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <View style={styles.flex}>
                  <AppText size={fontSize.body} weight="bold" numberOfLines={1}>
                    {`أوردر ${orderLabel(o.orderNumber, o.id)} · ${orderTitle(o)}`}
                  </AppText>
                  <AppText size={fontSize.sm} color={colors.textMuted}>
                    {whenText(o.createdAt)}
                  </AppText>
                </View>
                <ChevronLeftIcon size={18} color={colors.textMuted} />
              </Pressable>
            ))
          )}
        </Card>
      ) : null}

      {error ? (
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {error}
        </AppText>
      ) : null}

      {tickets && tickets.length > 0 ? (
        <Card padding={spacing.xl} gap={spacing.md}>
          <SectionTitle>رسايلك مع الدعم</SectionTitle>
          {tickets.map((t) => {
            const st = TICKET_STATUS[t.status];
            const last = t.lastMessage;
            return (
              <Pressable
                key={t.id}
                onPress={() => router.push({ pathname: '/support-ticket', params: { id: String(t.id) } })}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <View style={styles.flex}>
                  <View style={styles.head}>
                    <AppText size={fontSize.body} weight="bold" style={styles.flex} numberOfLines={1}>
                      {`${problemLabel(t.type)} · أوردر ${orderLabel(t.orderNumber, t.orderId)}`}
                    </AppText>
                    <StatusPill label={st.label} tone={st.tone} compact />
                  </View>
                  <AppText size={fontSize.sm} color={last?.from === 'support' ? colors.primary : colors.textMuted} numberOfLines={1}>
                    {last ? `${last.from === 'support' ? 'الدعم: ' : 'إنت: '}${last.body}` : (t.note ?? '')}
                  </AppText>
                  <AppText size={fontSize.xs} color={colors.placeholder}>
                    {whenText(t.updatedAt)}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
        </Card>
      ) : null}
    </ScreenContainer>
  );
}

function Choice({ icon, title, hint, selected, onPress }: { icon: React.ReactNode; title: string; hint: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.choice, selected && styles.choiceOn, pressed && styles.pressed]}>
      <View style={styles.choiceIcon}>{icon}</View>
      <View style={styles.flex}>
        <AppText size={fontSize.md} weight="bold">
          {title}
        </AppText>
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {hint}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, padding: spacing.lg },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pressed: { opacity: 0.75 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primaryTint },
  choiceIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
});
