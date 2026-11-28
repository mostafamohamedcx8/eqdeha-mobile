import { useEffect, useRef, useState } from 'react';
import { requireOptionalNativeModule } from 'expo';
import type * as ExpoAudio from 'expo-audio';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { fileUrl } from '@/api/config';
import type { VoiceNote as VoiceNoteDto } from '@/api/orders';
import { MicIcon, PauseIcon, PlayIcon, StopIcon, TrashIcon } from '@/components/icons';
import { AppText } from '@/components/ui';
import type { DraftVoice } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { askToOpenSettings, showErrorPopup, showInfo } from '@/utils/alert';
import { ar } from '@/utils/format';

/**
 * expo-audio is a native module: an app build made before it was added doesn't have it, and importing it there
 * throws at load time — which took down EVERY screen that shows a voice note. So it is loaded only when its native
 * part is in this build; otherwise the voice parts show a short note and the rest of the screen works.
 */
const audio: typeof ExpoAudio | null =
  Platform.OS === 'web' || requireOptionalNativeModule('ExpoAudio') != null
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-audio') as typeof ExpoAudio)
    : null;

/** Shown instead of the player / recorder in a build without the audio module. */
function NoAudio() {
  return (
    <View style={[styles.player, styles.playerPlain]}>
      <AppText size={fontSize.sm} color={colors.textMuted} style={styles.flex}>
        التسجيلات الصوتية محتاجة آخر نسخة من التطبيق
      </AppText>
    </View>
  );
}

/** Longest recording the app makes (the backend keeps up to 120 s too). */
export const MAX_VOICE_SECONDS = 120;

/** 75 → "١:١٥" */
export function voiceTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return ar(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
}

/**
 * Play a recording: play / pause, progress bar, time. `end` = an extra control after the time (e.g. delete).
 * `uri` = a local file (before sending) or a server URL (`fileUrl(voiceNote.url)`).
 */
type PlayerProps = { uri: string; durationSec: number; end?: React.ReactNode; tone?: 'light' | 'plain' };

export function VoicePlayer(props: PlayerProps) {
  return audio ? <AudioPlayer {...props} audio={audio} /> : <NoAudio />;
}

function AudioPlayer({ uri, durationSec, end, tone = 'light', audio }: PlayerProps & { audio: typeof ExpoAudio }) {
  const { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } = audio;
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const total = status.duration > 0 ? status.duration : durationSec;
  const pos = Math.min(status.currentTime, total);
  const progress = total > 0 ? pos / total : 0;

  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      player.seekTo(0).catch(() => {});
    }
  }, [status.didJustFinish, player]);

  const toggle = async () => {
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      if (total > 0 && pos >= total - 0.25) await player.seekTo(0);
      player.play();
    } catch {
      showErrorPopup('مش قادرين نشغّل التسجيل دلوقتي، جرّب تاني.');
    }
  };

  return (
    <View style={[styles.player, tone === 'plain' && styles.playerPlain]}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'وقّف التسجيل' : 'شغّل التسجيل'}
        style={styles.playBtn}>
        {status.playing ? <PauseIcon size={18} color={colors.textOnPrimary} /> : <PlayIcon size={18} color={colors.textOnPrimary} />}
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
      </View>
      <AppText size={fontSize.body2} weight="semibold" color={colors.textMuted}>
        {status.playing || pos > 0 ? voiceTime(pos) : voiceTime(total)}
      </AppText>
      {end}
    </View>
  );
}

/**
 * "سجّل طلبك صوت": record (up to MAX_VOICE_SECONDS) → listen → delete / record again. The file stays on the phone
 * until the order is sent (the order screen uploads it with `uploadVoiceNote`).
 */
type RecorderProps = { value: DraftVoice | null; onChange: (v: DraftVoice | null) => void; label?: string };

export function VoiceRecorder(props: RecorderProps) {
  return audio ? <AudioRecorder {...props} audio={audio} /> : <NoAudio />;
}

function AudioRecorder({ value, onChange, label = 'سجّل طلبك صوت', audio }: RecorderProps & { audio: typeof ExpoAudio }) {
  const { useAudioRecorder, RecordingPresets, setAudioModeAsync, requestRecordingPermissionsAsync } = audio;
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const startedAt = useRef(0);

  const finishRef = useRef<(keep: boolean) => void>(() => {});

  // own clock (the same on phones and web); stops by itself at the limit
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      if (!startedAt.current) return;
      const s = (Date.now() - startedAt.current) / 1000;
      setSeconds(s);
      if (s >= MAX_VOICE_SECONDS) finishRef.current(true);
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  const finish = async (keep: boolean) => {
    const begun = startedAt.current;
    if (!begun) return; // already finishing
    startedAt.current = 0;
    const length = (Date.now() - begun) / 1000;
    setRecording(false);
    try {
      await recorder.stop();
    } catch {
      /* already stopped */
    }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (!keep) return;
    const uri = recorder.uri;
    if (!uri) {
      showErrorPopup('التسجيل ماتحفظش، جرّب تسجّل تاني.');
      return;
    }
    if (length < 1) {
      showInfo('التسجيل قصير أوي', 'دوس سجّل واتكلم، وبعدين دوس خلاص.');
      return;
    }
    onChange({ uri, durationSec: Math.min(MAX_VOICE_SECONDS, Math.round(length)) });
  };

  useEffect(() => {
    finishRef.current = finish;
  });

  const start = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        if (perm.canAskAgain === false) askToOpenSettings('المايك مقفول', 'افتح الإعدادات واسمح للتطبيق يستخدم المايك عشان تسجّل طلبك.');
        else showInfo('المايك مقفول', 'لازم تسمح للتطبيق يستخدم المايك عشان تسجّل طلبك.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      setSeconds(0);
      setRecording(true);
    } catch {
      showErrorPopup('مش قادرين نسجّل دلوقتي، اتأكد إن المايك شغال وجرّب تاني.');
    }
  };

  if (recording) {
    return (
      <View style={styles.recording}>
        <View style={styles.dot} />
        <AppText size={fontSize.body} weight="bold" color={colors.dangerText} style={styles.flex}>
          {`بيسجّل… ${voiceTime(seconds)} / ${voiceTime(MAX_VOICE_SECONDS)}`}
        </AppText>
        <Pressable onPress={() => finish(false)} accessibilityRole="button" style={styles.textBtn}>
          <AppText size={fontSize.body2} weight="bold" color={colors.textMuted}>
            إلغاء
          </AppText>
        </Pressable>
        <Pressable onPress={() => finish(true)} accessibilityRole="button" accessibilityLabel="خلّص التسجيل" style={styles.stopBtn}>
          <StopIcon size={14} color={colors.textOnPrimary} />
          <AppText size={fontSize.body2} weight="bold" color={colors.textOnPrimary}>
            خلاص
          </AppText>
        </Pressable>
      </View>
    );
  }

  if (value) {
    return (
      <View style={styles.saved}>
        <AppText size={fontSize.sm} weight="semibold" color={colors.successText}>
          تسجيلك هيوصل للمندوب مع الطلب
        </AppText>
        <VoicePlayer
          uri={value.uri}
          durationSec={value.durationSec}
          end={
            <Pressable onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel="امسح التسجيل" style={styles.trash}>
              <TrashIcon size={18} color={colors.dangerText} />
            </Pressable>
          }
        />
      </View>
    );
  }

  return (
    <Pressable onPress={start} accessibilityRole="button" style={styles.recordBtn}>
      <MicIcon size={20} color={colors.primary} />
      <AppText size={fontSize.body} weight="bold" color={colors.primary}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    height: 46,
    borderRadius: radii.input,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  recording: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 46,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.input,
    backgroundColor: colors.dangerBg,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  textBtn: { paddingHorizontal: spacing.sm, height: 36, justifyContent: 'center' },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    height: 34,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.danger,
  },
  saved: { gap: spacing.xs },
  list: { gap: spacing.md },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ml,
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radii.input,
    backgroundColor: colors.primaryTint,
  },
  playerPlain: { backgroundColor: colors.neutralBg },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.primary },
  trash: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dangerBg,
  },
});

/** Request text for a card; a recording-only request reads "(طلب بالصوت)". */
export function requestText(text: string | null | undefined, hasVoice: boolean): string {
  const t = text?.trim() ?? '';
  return t || (hasVoice ? '(طلب بالصوت)' : '');
}

type WithVoices = { voiceNote?: VoiceNoteDto | null; stops: { id: number; shopName: string; voiceNote?: VoiceNoteDto | null }[] };

/**
 * Every recording of an order (the description's, or one per shop with the shop's name) — for the courier's
 * feed cards, so they hear what's needed before accepting. Nothing when the order has none.
 */
export function OrderVoiceNotes({ order }: { order: WithVoices }) {
  const stops = order.stops.filter((s) => s.voiceNote);
  if (!order.voiceNote && stops.length === 0) return null;
  return (
    <View style={styles.list}>
      {order.voiceNote ? <ServerVoice note={order.voiceNote} /> : null}
      {stops.map((s) => (
        <View key={s.id} style={styles.saved}>
          <AppText size={fontSize.sm} weight="semibold" color={colors.textMuted}>
            {`طلب ${s.shopName} بالصوت`}
          </AppText>
          <ServerVoice note={s.voiceNote!} />
        </View>
      ))}
    </View>
  );
}

/** A recording stored on the server. */
export function ServerVoice({ note, tone }: { note: VoiceNoteDto; tone?: 'light' | 'plain' }) {
  const uri = fileUrl(note.url);
  if (!uri) return null;
  return <VoicePlayer uri={uri} durationSec={note.durationSec} tone={tone} />;
}
