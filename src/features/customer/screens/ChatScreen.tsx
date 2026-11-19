import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, type ScrollViewInstance } from 'react-native';

import { AppText, Avatar, ChatBubble, ChatComposer, LinkText, ScreenContainer, TopBar } from '@/components/ui';
import { chatRows } from '@/features/chat/chatView';
import { useOrderChat } from '@/features/chat/useOrderChat';
import { courierView, orderLabel, trackingSubtitle } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { useSession } from '@/store/session';
import { colors, fontSize, spacing } from '@/theme';
import { goBack } from '@/utils/nav';

/**
 * 13-Chat (`?id=`) with the order's courier: history + live messages, photos, read receipts, "بيكتب…".
 * No call button: the API never gives the customer the courier's phone.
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
  const rows = chatRows(chat.messages, chat.pending, myId, chat.otherReadUpTo);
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
      {rows.map((r) => (
        <ChatBubble key={r.message.id} message={r.message} onRetry={r.pending ? () => chat.retry(r.pending!) : undefined} />
      ))}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.xxl, gap: spacing.ml },
  older: { alignSelf: 'center' },
});
