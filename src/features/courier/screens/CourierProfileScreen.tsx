import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { StarFilledIcon } from '@/components/icons';
import { AppText, Avatar, Button, Card, Header, KeyValueRow, LinkText, ScreenContainer } from '@/components/ui';
import { SupportCallButton } from '@/components/SupportCallButton';
import { fileUrl } from '@/api/config';
import { useCourier } from '@/store/courier';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { confirmAction, showInfo } from '@/utils/alert';
import { ar, money, phoneDisplay, rating } from '@/utils/format';
import { resetTo } from '@/utils/nav';
import { confirmDeleteAccount } from '@/features/auth/deleteAccount';
import { VEHICLE_LABEL, WALLET_LABEL } from '@/features/orders/orderView';

/**
 * "vodafone_cash" + "01015225665" → "فودافون كاش 01015225665": the number in Latin digits, unspaced, wrapped in
 * left-to-right marks (U+200E) so it stays one block after the label in Arabic text. InstaPay names ("x@instapay") too.
 */
function walletDisplay(type?: string | null, number?: string | null): string {
  if (!type || !number) return '—';
  const label = WALLET_LABEL[type as keyof typeof WALLET_LABEL] ?? type;
  return `${label} ‎${number.trim()}‎`;
}

/** "2000-05-01" → "١ / ٥ / ٢٠٠٠" */
function birthDateText(date?: string | null): string {
  const m = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '—';
  return `${ar(Number(m[3]))} / ${ar(Number(m[2]))} / ${ar(m[1])}`;
}

function Section({ title, action, onAction, children }: { title: string; action: string; onAction: () => void; children: React.ReactNode }) {
  return (
    <Card padding={spacing.xl} gap={spacing.md}>
      <View style={styles.sectionHead}>
        <AppText size={fontSize.lg} weight="extrabold">
          {title}
        </AppText>
        <LinkText weight="bold" size={fontSize.body2} onPress={onAction}>
          {action}
        </LinkText>
      </View>
      {children}
    </Card>
  );
}

/** 31-CProfile (tab: حسابي): the signed-in courier's real data from GET /api/v1/courier/me. */
export default function CourierProfileScreen() {
  const me = useCourier((s) => s.me);
  const meError = useCourier((s) => s.meError);
  const loadMe = useCourier((s) => s.loadMe);
  const points = useCourier((s) => s.points);
  const signOut = useSession((s) => s.signOut);

  // fresh data every time the tab opens
  useFocusEffect(
    useCallback(() => {
      void loadMe();
    }, [loadMe]),
  );

  // Editing goes through admin review and has no endpoint in the app yet.
  const reviewNotice = () =>
    showInfo('التعديل بيتراجع من الإدارة', 'تعديل البيانات والعربية لسه مش متاح من التطبيق. لو محتاج تغيّر حاجة كلّم الدعم، وأي تغيير بيرجع للإدارة تراجعه. المحفظة تقدر تغيّرها من شاشة المحفظة.');

  const logout = () =>
    confirmAction('تسجيل الخروج', 'متأكد إنك عايز تخرج من حسابك؟', 'خروج', () => {
      signOut().finally(() => resetTo('/courier-phone'));
    });

  if (!me) {
    return (
      <ScreenContainer contentStyle={styles.loading}>
        {meError ? (
          <>
            <AppText size={fontSize.md} center>
              {meError}
            </AppText>
            <Button title="جرّب تاني" onPress={() => void loadMe()} style={styles.retry} />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    );
  }

  const name = me.name?.trim() || '—';
  const vehicle = me.vehicleType ? VEHICLE_LABEL[me.vehicleType] ?? me.vehicleType : null;
  const vehicleText = [vehicle, me.vehicleColor].filter(Boolean).join(' ');
  const approved = me.approvalStatus === 'approved';
  const phone10 = me.phone.replace(/^\+?20/, '');
  // wallet = −debt: negative = owes the app, positive = the app owes him
  const wallet = -me.debt;

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <Header paddingTop={50} paddingBottom={20} paddingHorizontal={spacing.xxl} radius={radii.header} gap={spacing.md} center>
          <Avatar initial={name.charAt(0)} uri={fileUrl(me.photoUrl)} size={84} fontSize={32} style={styles.avatar} />
          <AppText size={fontSize.h3} weight="extrabold" color={colors.textOnPrimary}>
            {name}
          </AppText>
          <View style={styles.verified}>
            <AppText size={fontSize.sm} weight="bold" color={colors.textOnPrimary}>
              {`${approved ? '✓ حساب متفعّل' : 'الحساب مستني المراجعة'}${vehicleText ? ` · ${vehicleText}` : ''}`}
            </AppText>
          </View>
          <Pressable onPress={() => router.push('/courier-reviews')} accessibilityRole="button" style={styles.ratingCard}>
            <StarFilledIcon size={22} />
            <AppText size={fontSize.h4} weight="extrabold" color={colors.textOnPrimary} style={styles.flex}>
              {me.ratingCount > 0 ? `${rating(me.ratingAvg)} ` : 'لسه جديد '}
              <AppText size={fontSize.sm} weight="semibold" color={colors.textOnPrimaryMuted}>
                {me.ratingCount > 0 ? `من ${ar(me.ratingCount)} تقييم` : 'مفيش تقييمات لسه'}
              </AppText>
            </AppText>
            <AppText size={fontSize.body2} weight="bold" color={colors.accent}>
              شوف تقييماتي ←
            </AppText>
          </Pressable>
        </Header>
      }
      contentStyle={styles.body}>
      <View style={styles.stats}>
        <Pressable onPress={() => router.push('/courier-points')} accessibilityRole="button" style={styles.stat}>
          <AppText size={fontSize.h4} weight="extrabold" color={colors.accentIcon} center>
            {`★ ${ar(points)}`}
          </AppText>
          <AppText size={fontSize.xs} color={colors.textMuted} center>
            نقطة
          </AppText>
        </Pressable>
        <Pressable onPress={() => router.navigate('/courier-wallet')} accessibilityRole="button" style={styles.stat}>
          <AppText
            size={fontSize.h4}
            weight="extrabold"
            color={wallet < 0 ? colors.dangerText : wallet > 0 ? colors.successText : colors.text}
            center
            style={styles.ltr}>
            {wallet === 0 ? money(0) : `${wallet < 0 ? '−' : '+'}${money(Math.abs(wallet))}`}
          </AppText>
          <AppText size={fontSize.xs} color={colors.textMuted} center>
            {wallet < 0 ? 'عليك للتطبيق' : wallet > 0 ? 'ليك عند التطبيق' : 'المحفظة'}
          </AppText>
        </Pressable>
      </View>

      <Section title="بياناتي" action="تعديل" onAction={reviewNotice}>
        <KeyValueRow
          label="الموبايل"
          color={colors.textMuted}
          value={
            <AppText size={fontSize.body} weight="bold" style={styles.ltr}>
              {phoneDisplay(phone10)}
            </AppText>
          }
        />
        <KeyValueRow label="العنوان" value={me.address || '—'} color={colors.textMuted} valueColor={colors.text} valueWeight="bold" />
        <KeyValueRow label="تاريخ الميلاد" value={birthDateText(me.birthDate)} color={colors.textMuted} valueColor={colors.text} valueWeight="bold" />
        <KeyValueRow
          label="محفظتك (للعملاء)"
          color={colors.textMuted}
          value={
            <AppText size={fontSize.body} weight="bold">
              {walletDisplay(me.walletType, me.walletNumber)}
            </AppText>
          }
        />
      </Section>

      <Section title="العربية والبطاقة" action="تحديث" onAction={reviewNotice}>
        <KeyValueRow label="النوع واللون" value={vehicleText || '—'} color={colors.textMuted} valueColor={colors.text} valueWeight="bold" />
        <KeyValueRow label="اللوحة" value={me.plateNumber || '—'} color={colors.textMuted} valueColor={colors.text} valueWeight="bold" />
        <KeyValueRow
          label="البطاقة"
          value={approved ? '✓ اتراجعت' : 'لسه'}
          color={colors.textMuted}
          valueColor={approved ? colors.successText : colors.textMuted}
          valueWeight="bold"
        />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          أي تغيير في البطاقة أو العربية بيرجع للإدارة تراجعه تاني.
        </AppText>
      </Section>

      <Card padding={spacing.xl} gap={0} style={styles.menu}>
        {[
          { l: 'المحفظة والعمولة', on: () => router.navigate('/courier-wallet') },
          { l: 'سجل الأوردرات', on: () => router.push('/courier-orders') },
          { l: 'كلّم الإدارة', on: () => showInfo('كلّم الإدارة', 'الإدارة هتتواصل معاك على رقمك في أقرب وقت.') },
          { l: 'شروط المناديب', on: () => router.push({ pathname: '/terms', params: { role: 'courier' } }) },
        ].map((m, i, arr) => (
          <Pressable key={m.l} onPress={m.on} accessibilityRole="button" style={[styles.menuRow, i < arr.length - 1 && styles.menuBorder]}>
            <AppText size={fontSize.md} weight="semibold">
              {m.l}
            </AppText>
          </Pressable>
        ))}
      </Card>

      <SupportCallButton />
      <Button variant="danger" title="تسجيل الخروج" onPress={logout} style={styles.logout} />
      {/* soft delete (nothing removed); refused while an order runs or while the courier owes the app */}
      <LinkText weight="regular" size={fontSize.sm} color={colors.textMuted} style={styles.delete} onPress={confirmDeleteAccount}>
        مسح الحساب
      </LinkText>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  ltr: { writingDirection: 'ltr' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xxl },
  retry: { alignSelf: 'stretch' },
  avatar: { borderWidth: 3, borderColor: colors.surface },
  verified: { paddingHorizontal: spacing.ml, paddingVertical: spacing.xxs, borderRadius: radii.pill, backgroundColor: colors.primaryLight },
  ratingCard: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ml,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.input,
    backgroundColor: colors.primaryLight,
  },
  body: { padding: spacing.xl, gap: spacing.lg },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, padding: spacing.ml, borderRadius: radii.input, backgroundColor: colors.surface },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  menu: { paddingVertical: spacing.xs },
  menuRow: { paddingVertical: spacing.lg },
  menuBorder: { borderBottomWidth: 1, borderBottomColor: colors.dividerLight },
  logout: { borderRadius: radii.input, backgroundColor: colors.surface },
  delete: { alignSelf: 'center' },
});
