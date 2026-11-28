import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { getTicket, sendTicketMessage, type SupportTicket } from '@/api/support';
import { AppText, ChatBubble, ChatComposer, ScreenContainer, StatusPill, TopBar } from '@/components/ui';
import { orderLabel, timeText, whenText } from '@/features/orders/orderView';
import type { ChatMessage } from '@/mocks/types';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { goBack } from '@/utils/nav';

import { problemLabel, TICKET_STATUS } from '../supportView';

/** How often the open conversation re-reads support's replies (the reply notification also arrives live). */
const POLL_MS = 8_000;

/**
 * `/support-ticket?id=<complaintId>`: my conversation with support about one order. My first message is the
 * complaint itself; support answers from the dashboard. Closed → the resolution, no more messages.
 */
export default function SupportTicketScreen() {
  const { id: param } = useLocalSearchParams<{ id?: string }>();
  const id = Number(param);
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const lastCount = useRef(-1);

  const load = useCallback(() => {
    if (!id) return;
    getTicket(id)
      .then((t) => {
        setTicket(t);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, POLL_MS);
      return () => clearInterval(t);
    }, [load]),
  );

  const send = async () => {
    const body = draft.trim();
    if (!body || sending || !ticket) return;
    setSending(true);
    try {
      setTicket(await sendTicketMessage(ticket.id, body));
      setDraft('');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'COMPLAINT_CLOSED') load();
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const open = ticket ? ticket.status !== 'closed' : false;
  const rows: ChatMessage[] = ticket
    ? [
        { id: 'first', from: 'me', text: ticket.note ?? problemLabel(ticket.type), time: timeText(ticket.createdAt) },
        ...ticket.messages.map<ChatMessage>((m) => ({
          id: String(m.id),
          from: m.from === 'me' ? 'me' : 'them',
          text: m.body,
          time: timeText(m.at),
        })),
      ]
    : [];
  const st = ticket ? TICKET_STATUS[ticket.status] : null;

  return (
    <ScreenContainer
      statusBar="light"
      scrollRef={scroll}
      onContentSizeChange={() => {
        // follow new lines only (not on every poll)
        if (rows.length !== lastCount.current) {
          lastCount.current = rows.length;
          scroll.current?.scrollToEnd({ animated: true });
        }
      }}
      header={
        <TopBar
          title="الدعم"
          titleSize={17}
          subtitle={ticket ? `${problemLabel(ticket.type)} · أوردر ${orderLabel(ticket.orderNumber, ticket.orderId)}` : undefined}
          onBack={() => goBack('/support')}
          paddingBottom={16}
          end={st ? <StatusPill label={st.label} tone={st.tone} compact /> : undefined}
        />
      }
      footer={
        open ? (
          <ChatComposer value={draft} onChangeText={setDraft} onSend={send} placeholder="اكتب رسالتك للدعم..." />
        ) : undefined
      }
      contentStyle={styles.list}>
      {!ticket && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {error && !ticket ? (
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {error}
        </AppText>
      ) : null}
      {ticket ? (
        <AppText size={fontSize.sm} color={colors.textMuted} center>
          {`بدأت المحادثة ${whenText(ticket.createdAt)}`}
        </AppText>
      ) : null}
      {rows.map((m) => (
        <ChatBubble key={m.id} message={m} />
      ))}
      {ticket && open && ticket.messages.every((m) => m.from === 'me') ? (
        <View style={styles.waiting}>
          <AppText size={fontSize.body2} color={colors.textMuted} center>
            رسالتك وصلت للدعم، هيرد عليك هنا وهيوصلك إشعار.
          </AppText>
        </View>
      ) : null}
      {ticket && !open ? (
        <View style={styles.closed}>
          <AppText size={fontSize.body2} weight="bold" color={colors.successText} center>
            الدعم قفل الشكوى
          </AppText>
          {ticket.resolutionNote ? (
            <AppText size={fontSize.body2} color={colors.successText} center>
              {ticket.resolutionNote}
            </AppText>
          ) : null}
          <AppText size={fontSize.sm} color={colors.textMuted} center>
            لو لسه في مشكلة ابعت رسالة جديدة من صفحة الدعم.
          </AppText>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.ml, padding: spacing.lg },
  waiting: { alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.divider },
  closed: { gap: spacing.xs, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.successBg },
});
