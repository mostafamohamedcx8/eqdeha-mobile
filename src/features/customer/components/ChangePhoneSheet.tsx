import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';

import { changePhoneSendOtp, changePhoneVerify, type UserProfile } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { WhatsappIcon } from '@/components/icons';
import { AppText, Button, DirectionView, FieldError, LinkText, OtpInput, PhoneField } from '@/components/ui';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar } from '@/utils/format';
import { formatEgPhone, normalizeEgPhone, otpError, phoneError } from '@/utils/validation';

/** Backend errors about the typed code (shown under the boxes). */
const CODE_ERRORS = new Set(['OTP_INVALID', 'OTP_EXPIRED', 'OTP_TOO_MANY_ATTEMPTS', 'VALIDATION_FAILED']);

type Props = {
  onClose: () => void;
  /** The number changed (code verified): the updated account. */
  onChanged: (user: UserProfile) => void;
};

/**
 * "غيّر رقمك" popup on the account screen: new number → WhatsApp code to THAT number → verify → the account's number
 * changes. Closing it (or a wrong code) leaves the old number as it is. Mount it only while open (fresh every time).
 */
export function ChangePhoneSheet({ onClose, onChanged }: Props) {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const newPhone = normalizeEgPhone(phone);

  const send = async () => {
    setSubmitted(true);
    if (busy || phoneError(phone)) return;
    setBusy(true);
    setError(null);
    try {
      const sent = await changePhoneSendOtp(newPhone);
      setSeconds(sent.resendAfterSeconds);
      setCode('');
      setSubmitted(false);
      setStep('code');
    } catch (e) {
      // same number, used by another account, too many codes, no internet… → under the field
      setError(e instanceof ApiError && e.fieldErrors.phone ? e.fieldErrors.phone : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setSubmitted(true);
    if (busy || otpError(code)) return;
    setBusy(true);
    setError(null);
    try {
      onChanged(await changePhoneVerify(newPhone, code));
    } catch (e) {
      if (e instanceof ApiError && (CODE_ERRORS.has(e.code) || e.fieldErrors.code)) setError(e.fieldErrors.code ?? e.message);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const fieldError = error ?? (submitted ? (step === 'phone' ? phoneError(phone) : otpError(code)) : null);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <DirectionView dir="rtl" style={styles.flex}>
        <KeyboardAvoidingView behavior="padding" style={styles.flex}>
          <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="اقفل">
            {/* taps inside the card don't close it */}
            <Pressable style={styles.card} onPress={() => undefined} accessible={false}>
              <View style={styles.iconBox}>
                <WhatsappIcon color={colors.primary} />
              </View>
              <AppText size={fontSize.h4} weight="extrabold" center>
                {step === 'phone' ? 'غيّر رقم الموبايل' : 'اكتب الكود'}
              </AppText>

              {step === 'phone' ? (
                <>
                  <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted} center>
                    اكتب الرقم الجديد وهنبعتلك عليه كود واتساب. رقمك مش هيتغير غير لما تأكد الكود
                  </AppText>
                  <PhoneField
                    value={phone}
                    onChangeText={(t) => {
                      setPhone(t);
                      setError(null);
                    }}
                    error={fieldError}
                    autoFocus
                    onSubmitEditing={send}
                  />
                  <Button title="ابعت الكود" onPress={send} loading={busy} />
                </>
              ) : (
                <>
                  <View style={styles.center}>
                    <AppText size={fontSize.body2} color={colors.textMuted} center>
                      بعتنا كود من ٦ أرقام على واتساب على رقم
                    </AppText>
                    <AppText size={fontSize.body} weight="bold" style={styles.ltr}>
                      {`+20 ${formatEgPhone(newPhone)}`}
                    </AppText>
                    <LinkText
                      weight="bold"
                      size={fontSize.body2}
                      onPress={() => {
                        setStep('phone');
                        setError(null);
                      }}>
                      رقم تاني
                    </LinkText>
                  </View>
                  <OtpInput
                    value={code}
                    onChangeText={(c) => {
                      setCode(c);
                      setError(null);
                    }}
                    hasError={!!fieldError}
                  />
                  {fieldError ? <FieldError message={fieldError} center /> : null}
                  {seconds > 0 ? (
                    <AppText size={fontSize.body2} color={colors.textMuted} center>
                      {`تقدر تطلب كود جديد بعد ${ar(seconds)} ثانية`}
                    </AppText>
                  ) : (
                    <LinkText size={fontSize.body2} style={styles.selfCenter} onPress={send}>
                      ابعتلي كود جديد
                    </LinkText>
                  )}
                  <Button title="تأكيد وتغيير الرقم" onPress={verify} loading={busy} />
                </>
              )}
              <LinkText weight="bold" size={fontSize.body2} color={colors.textMuted} style={styles.selfCenter} onPress={onClose}>
                إلغاء
              </LinkText>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </DirectionView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xxl, backgroundColor: 'rgba(0,0,0,0.5)' },
  card: { gap: spacing.lg, padding: spacing.xl, borderRadius: radii.card, backgroundColor: colors.surface },
  iconBox: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { alignItems: 'center', gap: spacing.xs },
  selfCenter: { alignSelf: 'center' },
  ltr: { writingDirection: 'ltr' },
});
