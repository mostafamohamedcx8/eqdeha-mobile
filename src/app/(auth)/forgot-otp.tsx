import { router, useLocalSearchParams } from 'expo-router';

import { forgotSendOtp, forgotVerifyOtp } from '@/api/auth';
import { useForgotDraft } from '@/features/auth/forgotDraft';
import { OtpScreen } from '@/features/auth/screens/OtpScreen';
import { goBack } from '@/utils/nav';

/** Forgot password 2/3: WhatsApp code → reset token (kept in memory) → new password. */
export default function ForgotOtp() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const draft = useForgotDraft();
  const phone = draft.phone ?? params.phone ?? '';

  return (
    <OtpScreen
      phone={phone}
      resendSeconds={draft.resendAfterSeconds}
      onBack={() => goBack('/forgot-password')}
      onChangeNumber={() => goBack('/forgot-password')}
      onResend={async () => {
        const sent = await forgotSendOtp(phone);
        draft.setSent(phone, sent.resendAfterSeconds);
        return sent.resendAfterSeconds;
      }}
      onConfirm={async (code) => {
        const verified = await forgotVerifyOtp(phone, code);
        draft.setVerified(verified.verificationToken);
        router.push('/reset-password');
      }}
    />
  );
}
