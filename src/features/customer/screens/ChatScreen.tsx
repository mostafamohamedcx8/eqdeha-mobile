import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type ScrollViewInstance } from 'react-native';

import { PhoneCallIcon } from '@/components/icons';
import { AppText, Avatar, ChatBubble, ChatComposer, LinkText, ScreenContainer, TopBar } from '@/components/ui';
import { FinalInvoiceChatCard } from '@/features/chat/FinalInvoiceChatCard';
import { chatRows, finalInvoiceKey, latestFinalLine } from '@/features/chat/chatView';
import { useOrderChat } from '@/features/chat/useOrderChat';
import { courierView, orderLabel, trackingSubtitle } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { goBack } from '@/utils/nav';
import { callPhone } from '@/utils/phone';

/**
 * 13-Chat (`?id=`) with the order's courier: history + live messages, photos, read receipts, "بيكتب…".
 * Call button (top): a normal phone call to the courier, outside the app. The API sends the courier's phone only
 * while the order is in progress (accepted … to_customer), so the button shows only then.
 */
export default function ChatScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = useOrderIdParam(params.id);
  const myId = useSession((s) => s.user?.id ?? null);
  const { order } = useCustomerOrder(id, { poll: false });
  const chat = useOrderChat(id, myId);
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const lastKey = useRef('');

  const c = order?.courier ? courierView(order.courier) : null;
  const courierPhone = order?.courier?.phone ?? null;
  const rows = chatRows(chat.messages, chat.pending, myId, chat.otherReadUpTo);
  const lastFinal = latestFinalLine(rows);
  const finalKey = finalInvoiceKey(rows);
  const openInvoice = (invoice: number) => router.push({ pathname: '/invoice', params: { id: String(id ?? ''), invoice: String(invoice) } });
  const newest = rows[rows.length - 1]?.message.id ?? '';

  const send = () => {
    chat.sendText(draft);
    setDraft('');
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
        <TopBar
          title={c ? `${c.firstName} – المندوب` : 'الشات'}
          titleSize={17}
          subtitle={
            chat.otherTyping
              ? 'بيكتب…'
              : order
                ? `أوردر ${orderLabel(order.orderNumber, order.id)} · ${trackingSubtitle(order)}`
                : ''
          }
          onBack={() => goBack({ pathname: '/tracking', params: { id: String(id ?? '') } })}
          paddingBottom={16}
          leading={c ? <Avatar initial={c.initial} uri={c.photo} bg={c.avatarBg} fg={c.avatarFg} size={44} fontSize={18} /> : undefined}
          end={
            courierPhone ? (
              <Pressable onPress={() => callPhone(courierPhone)} accessibilityRole="button" accessibilityLabel="اتصل بالمندوب" style={styles.call}>
                <PhoneCallIcon size={20} color={colors.surface} />
              </Pressable>
            ) : undefined
          }
        />
      }
      footer={
        <ChatComposer
          value={draft}
          onChangeText={(t) => {
            setDraft(t);
            if (t) chat.notifyTyping();
          }}
          onSend={send}
          onImage={chat.sendImage}
        />
      }
      contentStyle={styles.list}>
      {chat.loading ? <ActivityIndicator color={colors.primary} /> : null}
      {chat.error && !rows.length ? (
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {chat.error}
        </AppText>
      ) : null}
      {chat.hasMore ? (
        chat.loadingOlder ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <LinkText weight="bold" size={fontSize.body2} style={styles.older} onPress={chat.loadOlder}>
            رسايل أقدم
          </LinkText>
        )
      ) : null}
      {!chat.loading && !rows.length && !chat.error ? (
        <AppText size={fontSize.body2} color={colors.textMuted} center>
          ابدأ الكلام مع المندوب، وابعتله صورة لو محتاج.
        </AppText>
      ) : null}
      {rows.map((r) =>
        r.message.link === 'final_invoice' && id != null ? (
          <FinalInvoiceChatCard
            key={r.message.id}
            orderId={id}
            text={r.message.text ?? ''}
            latest={r.message.id === lastFinal}
            refreshKey={finalKey}
            onOpenInvoice={openInvoice}
            onPay={() => router.push({ pathname: '/final-invoice', params: { id: String(id) } })}
          />
        ) : (
          <ChatBubble
            key={r.message.id}
            message={r.message}
            onRetry={r.pending ? () => chat.retry(r.pending!) : undefined}
            onOpenInvoice={openInvoice}
          />
        ),
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.xxl, gap: spacing.ml },
  older: { alignSelf: 'center' },
  call: { width: 42, height: 42, borderRadius: radii.md, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
});
