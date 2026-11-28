import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { forgotSendOtp } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { WhatsappIcon } from '@/components/icons';
import { Button, PhoneField, ScreenContainer, Spacer } from '@/components/ui';
import { colors, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { goBack } from '@/utils/nav';
import { normalizeEgPhone, phoneError } from '@/utils/validation';

import { AuthHeader } from '../components/AuthHeader';
import { useForgotDraft } from '../forgotDraft';

/**
 * Forgot password 1/3: phone number (same style as 00c-Login) → POST /auth/password/forgot sends a WhatsApp code.
 * Unknown number → under the field; max 4 reset codes per phone in 24 h (OTP_DAILY_LIMIT) → popup.
 */
export default function ForgotPhoneScreen() {
  const [phone, setPhone] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const phoneRef = useRef<TextInputInstance>(null);
  const setSent = useForgotDraft((s) => s.setSent);

  const error = serverError ?? (submitted ? phoneError(phone) : null);

  const send = async () => {
    setSubmitted(true);
    if (sending) return;
    if (phoneError(phone)) {
      phoneRef.current?.focus();
      return;
    }
    const normalized = normalizeEgPhone(phone);
    setSending(true);
    setServerError(null);
    try {
      const sent = await forgotSendOtp(normalized);
      setSent(normalized, sent.resendAfterSeconds);
      router.push({ pathname: '/forgot-otp', params: { phone: normalized } });
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.phone) {
        // number not registered / not valid → under the field, cursor back in it
        setServerError(e.fieldErrors.phone);
        phoneRef.current?.focus();
        return;
      }
      if (e instanceof ApiError && e.code === 'OTP_RESEND_TOO_SOON' && useForgotDraft.getState().phone === normalized) {
        // a code for this number went out a moment ago (came back from the code screen): use that one
        router.push({ pathname: '/forgot-otp', params: { phone: normalized } });
        return;
      }
      // too many codes today, no internet… → popup
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScreenContainer statusBar="light" paddingBottom={28}>
      <AuthHeader
        title="نسيت الباسورد؟"
        subtitle="اكتب رقمك وهنبعتلك كود على واتساب تعمل بيه باسورد جديد"
        onBack={() => goBack('/login')}
      />
      <View style={styles.body}>
        <PhoneField
          ref={phoneRef}
          value={phone}
          onChangeText={(t) => {
            setPhone(t);
            setServerError(null);
          }}
          error={error}
          autoFocus
          onSubmitEditing={send}
        />
        <Spacer />
        <Button title="ابعتلي الكود على واتساب" icon={<WhatsappIcon color={colors.accentText} />} onPress={send} loading={sending} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingTop: spacing.s28, paddingHorizontal: spacing.s24, gap: spacing.s18 },
});
