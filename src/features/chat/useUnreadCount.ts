import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getUnreadCount, type ChatSocketMessage } from '@/api/chat';
import { DEST, useSocketEvent } from '@/realtime/socket';

/**
 * Unread chat messages of order `orderId` (badge on the chat button): read from the server when the screen gets
 * focus (e.g. back from the chat), +1 on every live message from the other side. `enabled` = a chat exists.
 */
export function useUnreadCount(orderId: number | null, myId: number | null, enabled = true) {
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (orderId == null || !enabled) return;
      let active = true;
      getUnreadCount(orderId)
        .then((n) => active && setUnread(n))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [orderId, enabled]),
  );

  useSocketEvent<ChatSocketMessage>(orderId != null && enabled ? DEST.chat(orderId) : null, (m) => {
    if (m.event === 'MESSAGE' && m.message && m.message.senderType !== 'system' && m.message.senderId !== myId) {
      setUnread((n) => n + 1);
    }
  });

  return unread;
}
