import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { CameraLensIcon, ImageIcon, SendIcon } from '@/components/icons';
import type { ChatMessage } from '@/mocks/types';
import { colors, fonts, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';
import { pickImage } from '@/utils/pickImage';

import { AppText } from './AppText';
import { PhotoPlaceholder } from './PhotoPlaceholder';
import { useDesignInsets } from './useDesignInsets';

/**
 * One message (13-Chat / 27-CChat). In RTL: mine on the right (teal),
 * theirs on the left (white), system notes centered.
 * A system line about an invoice (`message.invoiceId`) + `onOpenInvoice` → tappable, with "افتح الفاتورة" (customer and
 * courier chats); the final
 * invoice line (`message.link`) is drawn by the screens as `FinalInvoiceChatCard` (the invoice inside the chat).
 */
export function ChatBubble({
  message,
  compact,
  onRetry,
  onOpenInvoice,
}: {
  message: ChatMessage;
  compact?: boolean;
  onRetry?: () => void;
  onOpenInvoice?: (invoiceId: number) => void;
}) {
  if (message.variant === 'invoice' && message.invoice) {
    return (
      <View style={[styles.bubble, styles.invoiceCard, styles.mine]}>
        <AppText size={12} weight="bold" color={colors.accentIcon}>
          فاتورة اتبعتت للعميل
        </AppText>
        <AppText size={15} weight="extrabold" color={colors.accentText}>
          {`${message.text} · ${money(message.invoice.total)}`}
        </AppText>
        <AppText size={12} color={colors.warningText}>
          {`${ar(message.invoice.count)} ${message.invoice.count > 2 ? 'حاجات' : 'حاجة'} · صورة + GPS`}
        </AppText>
      </View>
    );
  }
  if (message.variant === 'unlock') {
    return (
      <View style={styles.unlock}>
        <AppText size={13} weight="bold" color={colors.successText} center>
          {message.text}
        </AppText>
      </View>
    );
  }
  if (message.from === 'system' && message.invoiceId != null && onOpenInvoice) {
    const invoiceId = message.invoiceId;
    return (
      <Pressable
        onPress={() => onOpenInvoice(invoiceId)}
        accessibilityRole="button"
        accessibilityLabel={`${message.text ?? ''}، افتح الفاتورة`}
        style={({ pressed }) => [styles.system, styles.systemLink, pressed && styles.pressed]}>
        <AppText size={12} color={colors.textMuted} center>
          {message.text}
        </AppText>
        <AppText size={12} weight="bold" color={colors.primary} center>
          افتح الفاتورة ‹
        </AppText>
      </Pressable>
    );
  }
  if (message.from === 'system') {
    return (
      <View style={styles.system}>
        <AppText size={12} color={colors.textMuted}>
          {message.text}
        </AppText>
      </View>
    );
  }
  const mine = message.from === 'me';
  const fg = mine ? colors.textOnPrimary : colors.text;
  const failed = message.status === 'failed';
  const meta = <BubbleMeta message={message} mine={mine} />;
  const bubble = message.image ? (
    <View style={[styles.bubble, styles.photoBubble, mine ? styles.mine : styles.theirs, failed && styles.failed]}>
      <ChatPhoto uri={message.image} caption={message.imageCaption} zoomable={!(failed && onRetry)} />
      {message.text ? (
        <AppText size={15} lineHeight={1.6} color={fg} style={styles.photoText}>
          {message.text}
        </AppText>
      ) : null}
      {meta}
    </View>
  ) : (
    <View style={[styles.bubble, styles.textBubble, compact && styles.compactBubble, mine ? styles.mine : styles.theirs, failed && styles.failed]}>
      <AppText size={compact ? 14 : 15} lineHeight={1.6} color={fg}>
        {message.text}
      </AppText>
      {meta}
    </View>
  );
  if (failed && onRetry) {
    return (
      <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="الرسالة متبعتتش، دوس عشان تبعتها تاني" style={styles.retryWrap}>
        {bubble}
        <AppText size={11} weight="bold" color={colors.dangerStrong}>
          متبعتتش · دوس عشان تبعت تاني
        </AppText>
      </Pressable>
    );
  }
  return bubble;
}

/** A photo in a chat bubble: tap → the photo big (full width, whole photo), tap anywhere → closed. */
function ChatPhoto({ uri, caption, zoomable }: { uri: string; caption?: string; zoomable: boolean }) {
  const [open, setOpen] = useState(false);
  const thumb = <PhotoPlaceholder uri={uri} caption={caption} width={220} height={220} iconSize={36} fit="contain" />;
  if (!zoomable) return thumb;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="كبّر الصورة">
        {thumb}
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.zoomBackdrop} onPress={() => setOpen(false)} accessibilityLabel="اقفل">
          <PhotoPlaceholder uri={uri} caption={caption} height={560} iconSize={48} fit="contain" style={styles.zoomPhoto} />
          <AppText size={13} color={colors.surface} center>
            دوس في أي حتة عشان تقفل
          </AppText>
        </Pressable>
      </Modal>
    </>
  );
}

const STATUS_MARK: Record<NonNullable<ChatMessage['status']>, string> = { sending: '…', failed: '!', sent: '✓', read: '✓✓' };

/** "٢:٣٠ م ✓✓" under a message (status only on mine). */
function BubbleMeta({ message, mine }: { message: ChatMessage; mine: boolean }) {
  if (!message.time && !message.status) return null;
  const mark = mine && message.status ? ` ${STATUS_MARK[message.status]}` : '';
  const read = message.status === 'read';
  return (
    <AppText
      size={10}
      color={mine ? (read ? colors.accent : colors.textOnPrimaryMuted) : colors.placeholder}
      style={[styles.meta, mine ? styles.metaMine : styles.metaTheirs]}>
      {`${message.time ?? ''}${mark}`}
    </AppText>
  );
}

type ComposerProps = {
  value: string;
  onChangeText: (v: string) => void;
  onSend: () => void;
  /** omit = text only (no camera / gallery buttons, e.g. the support chat) */
  onImage?: (uri: string) => void;
  placeholder?: string;
  /** 27-CChat: camera only, 42px controls, no own bar (sits inside the action bar). */
  compact?: boolean;
};

/** Bottom bar: camera, gallery, text, send. */
export function ChatComposer({ value, onChangeText, onSend, onImage, placeholder = 'اكتب رسالة...', compact }: ComposerProps) {
  const inset = useDesignInsets();
  const pick = async (source: 'camera' | 'gallery') => {
    const uri = await pickImage({ source });
    if (uri) onImage?.(uri);
  };
  return (
    <View style={compact ? styles.composerRow : [styles.composer, { paddingBottom: inset.bottom(28) }]}>
      {onImage ? (
        <Pressable onPress={() => pick('camera')} accessibilityRole="button" accessibilityLabel="صوّر وابعت" style={[styles.tool, compact && styles.box42]}>
          <CameraLensIcon color={colors.primary} />
        </Pressable>
      ) : null}
      {onImage && !compact ? (
        <Pressable onPress={() => pick('gallery')} accessibilityRole="button" accessibilityLabel="ابعت صورة من المعرض" style={styles.tool}>
          <ImageIcon color={colors.primary} />
        </Pressable>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel="اكتب رسالة"
        returnKeyType="send"
        onSubmitEditing={onSend}
        submitBehavior="submit"
        maxLength={500}
        cursorColor={colors.primary}
        selectionColor={colors.primary}
        style={[styles.input, compact && styles.input42]}
      />
      <Pressable onPress={onSend} accessibilityRole="button" accessibilityLabel="ابعت" style={[styles.send, compact && styles.send42]}>
        <SendIcon size={compact ? 18 : 20} color={colors.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  zoomBackdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', padding: spacing.lg, gap: spacing.lg },
  zoomPhoto: { alignSelf: 'stretch', backgroundColor: 'transparent' },
  system: {
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.divider,
  },
  systemLink: { borderRadius: radii.card, paddingVertical: spacing.sm, gap: 2, alignItems: 'center', maxWidth: '88%' },
  pressed: { opacity: 0.7 },
  bubble: { maxWidth: '78%', borderRadius: 18 },
  textBubble: { paddingVertical: spacing.ml, paddingHorizontal: spacing.xl },
  compactBubble: { paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16 },
  invoiceCard: {
    width: '78%',
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
    backgroundColor: colors.accentLight,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 16,
  },
  unlock: { alignSelf: 'stretch', paddingVertical: spacing.ml, paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.successBg },
  composerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  box42: { width: 42, height: 42 },
  input42: { height: 42, borderRadius: 21, fontSize: 14 },
  send42: { width: 42, height: 42, borderRadius: 21 },
  photoBubble: { padding: spacing.sm, gap: spacing.sm },
  photoText: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  failed: { opacity: 0.6 },
  retryWrap: { alignSelf: 'stretch', alignItems: 'flex-start', gap: 2 },
  meta: { marginTop: 2 },
  metaMine: { alignSelf: 'flex-end' },
  metaTheirs: { alignSelf: 'flex-start' },
  // RTL: flex-start = right side
  mine: { alignSelf: 'flex-start', backgroundColor: colors.primary, borderBottomStartRadius: 4 },
  theirs: { alignSelf: 'flex-end', backgroundColor: colors.surface, borderBottomEndRadius: 4 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.ml,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  tool: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    height: 44,
    paddingHorizontal: spacing.xl,
    paddingVertical: 0,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
