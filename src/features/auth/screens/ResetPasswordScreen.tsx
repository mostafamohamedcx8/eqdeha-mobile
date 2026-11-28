import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { resetPassword } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { Button, ScreenContainer, Spacer } from '@/components/ui';
import { spacing } from '@/theme';
import { showErrorPopup, showInfo } from '@/utils/alert';
import { goBack, resetTo } from '@/utils/nav';

import { AuthHeader } from '../components/AuthHeader';
import { PasswordPair, passwordPairValid } from '../components/PasswordPair';
import { useForgotDraft } from '../forgotDraft';

/** Forgot password 3/3: new password + confirm → POST /auth/password/reset (signs out every session). */
export default function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordServerError, setPasswordServerError] = useState<string | null>(null);
  const resetToken = useForgotDraft((s) => s.resetToken);

  /** The code step must be done (again): reloaded page, or the 15-minute token expired / was used. */
  const startOver = (message: string) => {
    useForgotDraft.getState().reset();
    showErrorPopup(message, undefined, () => router.replace('/forgot-password'));
  };

  const save = async () => {
    setSubmitted(true);
    if (saving || !passwordPairValid(password, confirm)) return;
    if (!resetToken) return startOver('أكّد رقمك بالكود الأول');
    setSaving(true);
    setPasswordServerError(null);
    try {
      await resetPassword(resetToken, password);
      useForgotDraft.getState().reset();
      // success popup, then the login screen (with its success note); the forgot screens leave the history,
      // so "back" can never return to this page
      showInfo('الباسورد اتغيّر', 'تم تغيير الباسورد بنجاح، ادخل بالباسورد الجديد', () =>
        resetTo({ pathname: '/login', params: { reset: '1' } }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.newPassword) setPasswordServerError(e.fieldErrors.newPassword);
      else if (e instanceof ApiError && e.code === 'VERIFICATION_TOKEN_INVALID') startOver(e.message);
      else showErrorPopup(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer statusBar="light" paddingBottom={28}>
      <AuthHeader title="باسورد جديد" subtitle="اختار باسورد قوي وماتقولوش لحد" onBack={() => goBack('/forgot-password')} />
      <View style={styles.body}>
        <PasswordPair
          label="الباسورد الجديد"
          size="lg"
          password={password}
          confirm={confirm}
          onChangePassword={(t) => {
            setPassword(t);
            setPasswordServerError(null);
          }}
          onChangeConfirm={setConfirm}
          showErrors={submitted}
          passwordServerError={passwordServerError}
        />
        <Spacer />
        <Button title="حفظ الباسورد" onPress={save} loading={saving} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingTop: spacing.s28, paddingHorizontal: spacing.s24, gap: spacing.s18 },
});
