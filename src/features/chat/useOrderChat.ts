import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getMessages, markRead, sendImage, sendText, type ChatMessageDto, type ChatSocketMessage } from '@/api/chat';
import { ApiError, errorMessage } from '@/api/client';
import { DEST, socket, usePollInterval, useSocketEvent } from '@/realtime/socket';
import { showErrorPopup } from '@/utils/alert';

/** A message I sent that the server hasn't confirmed (or refused). */
export type PendingMessage = {
  localId: string;
  kind: 'text' | 'image';
  body?: string;
  uri?: string;
  state: 'sending' | 'failed';
  createdAt: string;
};

/** Sending "typing" at most this often; the other side's "typing" shows this long after their last signal. */
const TYPING_SEND_MS = 3_000;
const TYPING_SHOW_MS = 4_000;
/** HTTP re-read of the newest page while the socket is down (30 s while it's up). */
const CHAT_POLL_MS = 5_000;

let localSeq = 0;

const byId = (a: ChatMessageDto, b: ChatMessageDto) => a.id - b.id;

/**
 * The chat of order `orderId` for the signed-in user `myId`: history (older pages on demand), live messages,
 * read receipts and "typing…" over the WebSocket, optimistic sending with retry. Reading the screen marks the
 * other side's messages read.
 */
export function useOrderChat(orderId: number | null, myId: number | null) {
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otherTyping, setOtherTyping] = useState(false);
  /** the other side read my messages up to this id */
  const [otherReadUpTo, setOtherReadUpTo] = useState(0);
  const [focused, setFocused] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSent = useRef(0);
  const lastMarked = useRef(0);
  const loaded = useRef(false);
  const every = usePollInterval(CHAT_POLL_MS);

  const merge = useCallback((list: ChatMessageDto[]) => {
    if (!list.length) return;
    setMessages((cur) => {
      const map = new Map(cur.map((m) => [m.id, m]));
      for (const m of list) map.set(m.id, m);
      return [...map.values()].sort(byId);
    });
  }, []);

  /** Newest page (first load, reconnect fallback). */
  const loadLatest = useCallback(async () => {
    if (orderId == null) return;
    try {
      const page = await getMessages(orderId);
      merge(page.items);
      if (!loaded.current) {
        loaded.current = true;
        setHasMore(page.hasMore);
        setNextBefore(page.nextBefore);
      }
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [orderId, merge]);

  const loadOlder = useCallback(async () => {
    if (orderId == null || !hasMore || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await getMessages(orderId, nextBefore);
      merge(page.items);
      setHasMore(page.hasMore);
      setNextBefore(page.nextBefore);
    } catch {
      // keep what is shown; the user can scroll up again
    } finally {
      setLoadingOlder(false);
    }
  }, [orderId, hasMore, loadingOlder, nextBefore, merge]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      loadLatest();
      const t = setInterval(loadLatest, every);
      return () => {
        setFocused(false);
        clearInterval(t);
      };
    }, [loadLatest, every]),
  );

  useSocketEvent<ChatSocketMessage>(orderId != null ? DEST.chat(orderId) : null, (m) => {
    if (m.event === 'MESSAGE' && m.message) {
      merge([m.message]);
      if (m.message.senderId != null && m.message.senderId !== myId) setOtherTyping(false);
    } else if (m.event === 'READ' && m.readerId !== myId && m.lastMessageId) {
      const upTo = m.lastMessageId;
      setOtherReadUpTo((v) => Math.max(v, upTo));
    } else if (m.event === 'TYPING' && m.userId !== myId) {
      setOtherTyping(true);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setOtherTyping(false), TYPING_SHOW_MS);
    }
  });

  useEffect(
    () => () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
    },
    [],
  );

  // Seen on screen → the other side's messages are read (one call per new newest message).
  // While this chat is on screen and the app is in front, tell the server (a subscription, nothing is sent there):
  // new messages of this order then don't raise a notification. Leaving the screen / background → notifications again.
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setAppActive(st === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!focused || !appActive || orderId == null) return;
    return socket.subscribe(DEST.chatOpen(orderId), () => {});
  }, [focused, appActive, orderId]);

  const newestFromOther = [...messages].reverse().find((m) => m.senderId != null && m.senderId !== myId)?.id ?? 0;
  useEffect(() => {
    if (!focused || orderId == null || newestFromOther <= lastMarked.current) return;
    lastMarked.current = newestFromOther;
    markRead(orderId, newestFromOther).catch(() => {
      lastMarked.current = 0; // try again next time
    });
  }, [focused, orderId, newestFromOther]);

  // read receipts already in the history
  const readFromHistory = messages.reduce((max, m) => (m.senderId === myId && m.readAt && m.id > max ? m.id : max), 0);

  const deliver = useCallback(
    async (p: PendingMessage) => {
      if (orderId == null) return;
      setPending((cur) => cur.map((x) => (x.localId === p.localId ? { ...x, state: 'sending' } : x)));
      try {
        const saved = p.kind === 'text' ? await sendText(orderId, p.body ?? '') : await sendImage(orderId, p.uri ?? '');
        merge([saved]);
        setPending((cur) => cur.filter((x) => x.localId !== p.localId));
      } catch (e) {
        if (e instanceof ApiError && (e.code === 'CHAT_CLOSED' || e.code === 'ORDER_NOT_FOUND' || e.status === 403)) {
          // not allowed any more — drop it and say why
          setPending((cur) => cur.filter((x) => x.localId !== p.localId));
          showErrorPopup(e.message);
        } else if (e instanceof ApiError && e.code === 'CHAT_RATE_LIMIT') {
          setPending((cur) => cur.map((x) => (x.localId === p.localId ? { ...x, state: 'failed' } : x)));
          showErrorPopup(e.message);
        } else {
          setPending((cur) => cur.map((x) => (x.localId === p.localId ? { ...x, state: 'failed' } : x)));
        }
      }
    },
    [orderId, merge],
  );

  const send = useCallback(
    (kind: 'text' | 'image', value: string) => {
      const v = kind === 'text' ? value.trim() : value;
      if (!v) return;
      const p: PendingMessage = {
        localId: `local-${++localSeq}`,
        kind,
        ...(kind === 'text' ? { body: v } : { uri: v }),
        state: 'sending',
        createdAt: new Date().toISOString(),
      };
      setPending((cur) => [...cur, p]);
      deliver(p);
    },
    [deliver],
  );

  /** Call on every keystroke; sends "typing" to the other side at most every 3 s. */
  const notifyTyping = useCallback(() => {
    if (orderId == null) return;
    const now = Date.now();
    if (now - lastTypingSent.current < TYPING_SEND_MS) return;
    lastTypingSent.current = now;
    socket.send(DEST.typing(orderId));
  }, [orderId]);

  return {
    messages,
    pending,
    loading,
    error,
    hasMore,
    loadingOlder,
    loadOlder,
    otherTyping,
    otherReadUpTo: Math.max(otherReadUpTo, readFromHistory),
    sendText: (body: string) => send('text', body),
    sendImage: (uri: string) => send('image', uri),
    retry: (p: PendingMessage) => deliver(p),
    discard: (p: PendingMessage) => setPending((cur) => cur.filter((x) => x.localId !== p.localId)),
    notifyTyping,
  };
}
