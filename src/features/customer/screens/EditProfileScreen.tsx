import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { updateProfile } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { fileUrl } from '@/api/config';
import { FemaleIcon, MaleIcon } from '@/components/icons';
import {
  AppText,
  Button,
  Card,
  DateField,
  Field,
  FieldAnchor,
  FieldError,
  FooterBar,
  ImagePickerBox,
  LinkText,
  OptionButton,
  ScreenContainer,
  TextField,
  TopBar,
  useFormFocus,
} from '@/components/ui';
import { useSession } from '@/store/session';
import { colors, fontSize, spacing } from '@/theme';
import { showErrorPopup, showInfo } from '@/utils/alert';
import { goBack } from '@/utils/nav';
import { dobError, dobToIso, emptyDate, fullNameError, isValidEmail, type DateParts } from '@/utils/validation';

type Gender = 'male' | 'female';

/** Screen fields, in the order they appear (first one with a problem gets the focus). */
const FIELDS = ['photo', 'name', 'email', 'dob', 'gender'] as const;
type FieldKey = (typeof FIELDS)[number];

/** Backend field name → screen field. Anything else is shown in a popup. */
const SERVER_FIELD: Record<string, FieldKey> = {
  photo: 'photo',
  fullName: 'name',
  email: 'email',
  birthDate: 'dob',
  gender: 'gender',
};

/** "1999-04-12" → { day: '12', month: '4', year: '1999' } (the three DateField boxes). */
function isoToDate(iso?: string): DateParts {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? { day: String(Number(m[3])), month: String(Number(m[2])), year: m[1] } : emptyDate;
}

/**
 * `/edit-profile` "تعديل بياناتي" (customer): name, email, birth date, gender and photo → PATCH /api/v1/auth/me.
 * The phone changes with a WhatsApp code from the account screen; the password through "نسيت الباسورد".
 */
export default function EditProfileScreen() {
  const user = useSession((s) => s.user);
  const setUser = useSession((s) => s.setUser);

  const initialPhoto = fileUrl(user?.photoUrl);
  const [photo, setPhoto] = useState<string | null>(initialPhoto);
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [dob, setDob] = useState<DateParts>(() => isoToDate(user?.birthDate));
  const [gender, setGender] = useState<Gender>(user?.gender ?? 'male');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const form = useFormFocus<FieldKey>();

  const local: Record<FieldKey, string | null> = {
    photo: null,
    name: fullNameError(name),
    email: email.trim() && !isValidEmail(email) ? 'الإيميل مش صحيح' : null,
    dob: dobError(dob),
    gender: null,
  };
  const errorOf = (k: FieldKey) => serverErrors[k] ?? (submitted ? local[k] : null);
  const clearServer = (k: FieldKey) => {
    if (serverErrors[k]) setServerErrors(({ [k]: _, ...rest }) => rest);
  };

  const save = async () => {
    setSubmitted(true);
    if (busy) return;
    if (form.focusFirst(FIELDS, (k) => !!local[k])) return;

    setBusy(true);
    setServerErrors({});
    try {
      const updated = await updateProfile({
        fullName: name,
        email,
        birthDate: dobToIso(dob),
        gender,
        // a NEW picked photo is a local URI; the current one is the server URL → don't send it again
        photoUri: photo && photo !== initialPhoto ? photo : undefined,
        removePhoto: !photo && !!initialPhoto,
      });
      await setUser(updated);
      showInfo('اتحفظ', 'بياناتك اتعدّلت');
      goBack('/account');
    } catch (e) {
      handleServerError(e);
    } finally {
      setBusy(false);
    }
  };

  /** Field errors → under the field + focus it. Everything else → popup. */
  const handleServerError = (e: unknown) => {
    const mapped: Partial<Record<FieldKey, string>> = {};
    const unmapped: string[] = [];
    if (e instanceof ApiError) {
      for (const [field, message] of Object.entries(e.fieldErrors)) {
        const key = SERVER_FIELD[field];
        if (key) mapped[key] = message;
        else unmapped.push(message);
      }
    }
    setServerErrors(mapped);
    const first = FIELDS.find((k) => mapped[k]);
    if (first) form.focusField(first);
    if (unmapped.length) showErrorPopup(unmapped.join('\n'));
    else if (!first) showErrorPopup(errorMessage(e));
  };

  return (
    <ScreenContainer
      statusBar="light"
      scrollRef={form.scrollRef}
      header={<TopBar title="تعديل بياناتي" onBack={() => goBack('/account')} />}
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button title="احفظ" weight="extrabold" onPress={save} loading={busy} />
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.xl} gap={spacing.xxl}>
        <FieldAnchor ref={form.anchor('photo')}>
          <View style={styles.photoBlock}>
            <View style={styles.photoRow}>
              <ImagePickerBox
                variant="avatar"
                value={photo}
                onChange={(uri) => {
                  setPhoto(uri);
                  clearServer('photo');
                }}
                hasError={!!errorOf('photo')}
                aspect={[1, 1]}
                accessibilityLabel="غيّر صورتك"
              />
              <View style={styles.flex}>
                <AppText size={fontSize.md} weight="bold">
                  صورتك الشخصية
                </AppText>
                <AppText size={fontSize.body2} color={colors.textMuted}>
                  دوس على الصورة عشان تغيّرها
                </AppText>
                {photo ? (
                  <LinkText weight="bold" size={fontSize.body2} color={colors.dangerText} onPress={() => setPhoto(null)}>
                    شيل الصورة
                  </LinkText>
                ) : null}
              </View>
            </View>
            {errorOf('photo') ? <FieldError message={errorOf('photo')!} /> : null}
          </View>
        </FieldAnchor>

        <FieldAnchor ref={form.anchor('name')}>
          <TextField
            ref={form.input('name')}
            label="الاسم بالكامل"
            placeholder="أحمد محمد علي"
            value={name}
            onChangeText={(t) => {
              setName(t);
              clearServer('name');
            }}
            error={errorOf('name')}
            textContentType="name"
            autoComplete="name"
            maxLength={100}
          />
        </FieldAnchor>
        <FieldAnchor ref={form.anchor('email')}>
          <TextField
            ref={form.input('email')}
            label="الإيميل (اختياري)"
            placeholder="name@gmail.com"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              clearServer('email');
            }}
            error={errorOf('email')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            maxLength={150}
            ltr
          />
        </FieldAnchor>
        <FieldAnchor ref={form.anchor('dob')}>
          <DateField
            ref={form.input('dob')}
            label="تاريخ الميلاد"
            value={dob}
            onChange={(d) => {
              setDob(d);
              clearServer('dob');
            }}
            error={errorOf('dob')}
          />
        </FieldAnchor>
        <FieldAnchor ref={form.anchor('gender')}>
          <Field label="النوع" error={errorOf('gender')}>
            <View style={styles.genders}>
              <OptionButton
                label="ذكر"
                selected={gender === 'male'}
                onPress={() => {
                  setGender('male');
                  clearServer('gender');
                }}
                icon={(c) => <MaleIcon color={c} />}
              />
              <OptionButton
                label="أنثى"
                selected={gender === 'female'}
                onPress={() => {
                  setGender('female');
                  clearServer('gender');
                }}
                icon={(c) => <FemaleIcon color={c} />}
              />
            </View>
          </Field>
        </FieldAnchor>
      </Card>
      <AppText size={fontSize.sm} color={colors.textMuted} center>
        رقم الموبايل بيتغيّر من صفحة حسابي بكود واتساب
      </AppText>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: spacing.xs },
  body: { gap: spacing.lg, padding: spacing.lg },
  photoBlock: { gap: spacing.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  genders: { flexDirection: 'row', gap: spacing.ml },
});
