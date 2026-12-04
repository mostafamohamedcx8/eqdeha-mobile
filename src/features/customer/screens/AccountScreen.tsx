import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BackIcon, BellIcon, ChatIcon, DocIcon, OrdersIcon, PinIcon } from '@/components/icons';
import { AppText, Avatar, Button, Card, Header, KeyValueRow, LinkText, ScreenContainer } from '@/components/ui';
import { getMe, localPhone } from '@/api/auth';
import { fileUrl } from '@/api/config';
import { getMyOrders } from '@/api/orders';
import { usePoints } from '@/store/points';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { confirmAction, showInfo } from '@/utils/alert';
import { ar, phoneDisplay } from '@/utils/format';
import { resetTo } from '@/utils/nav';

import { confirmDeleteAccount } from '@/features/auth/deleteAccount';

import { ChangePhoneSheet } from '../components/ChangePhoneSheet';

function MenuRow({
  icon,
  label,
  value,
  onPress,
  last,
}: {
  icon: React.ReactNode;
  label: string;
  value?: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.menuRow, !last && styles.menuBorder]}>
      {icon}
      <AppText size={fontSize.md} weight="semibold" style={styles.flex}>
        {label}
      </AppText>
      {value ? (
        <AppText size={fontSize.body2} color={colors.textMuted}>
          {value}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** "2026-11-20T…" → "نوفمبر" (+ the year when it isn't this year). */
function memberSince(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const month = MONTHS[d.getMonth()];
  return d.getFullYear() === new Date().getFullYear() ? month : `${month} ${ar(d.getFullYear())}`;
}

/** "2007-06-01" → "١ / ٦ / ٢٠٠٧" */
function birthDateText(date?: string): string {
  const m = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '—';
  return `${ar(Number(m[3]))} / ${ar(Number(m[2]))} / ${ar(m[1])}`;
}

/** 18-Account (tab: حسابي): the signed-in customer's real profile (GET /api/v1/auth/me), menu, sign out. */
export default function AccountScreen() {
  const user = useSession((s) => s.user);
  const setUser = useSession((s) => s.setUser);
  const signOut = useSession((s) => s.signOut);
  const points = usePoints((s) => s.summary?.balance ?? 0);
  const [ordersCount, setOrdersCount] = useState<number | null>(null);
  const [changingPhone, setChangingPhone] = useState(false);

  // fresh profile + orders count every time the tab opens (the stored copy may be from an older login)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getMe()
        .then((fresh) => {
          if (alive) void setUser(fresh);
        })
        .catch(() => undefined); // offline: keep showing the stored profile
      getMyOrders({ page: 0, size: 1 })
        .then((p) => {
          if (alive) setOrdersCount(p.totalItems);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [setUser]),
  );

  const name = user?.name?.trim() || '—';
  const phone10 = user?.phone ? localPhone(user.phone) : '';

  const logout = () =>
    confirmAction('تسجيل الخروج', 'متأكد إنك عايز تخرج من حسابك؟', 'خروج', () => {
      signOut().finally(() => resetTo('/phone'));
    });

  return (
    <ScreenContainer statusBar="light">
      {/* inside the scroll: the green card scrolls away with the page */}
      <Header paddingTop={50} paddingBottom={22} paddingHorizontal={spacing.xxl} radius={radii.header} gap={spacing.ml} center>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.navigate('/home')} accessibilityRole="button" accessibilityLabel="رجوع" style={styles.back}>
            <BackIcon color={colors.textOnPrimary} />
          </Pressable>
          <AppText size={fontSize.h3} weight="bold" color={colors.textOnPrimary}>
            حسابي
          </AppText>
          <View style={styles.backSpacer} />
        </View>
        <Avatar
          initial={name.charAt(0)}
          uri={fileUrl(user?.photoUrl)}
          size={88}
          fontSize={34}
          bg={colors.accentSoft}
          fg={colors.primary}
          style={styles.avatar}
        />
        <View style={styles.center}>
          <AppText size={fontSize.h3} weight="extrabold" color={colors.textOnPrimary}>
            {name}
          </AppText>
          {phone10 ? (
            <AppText size={fontSize.body} color={colors.textOnPrimaryMuted} style={styles.ltr}>
              {phoneDisplay(phone10)}
            </AppText>
          ) : null}
        </View>
        <View style={styles.stats}>
          <Pressable onPress={() => router.navigate('/orders')} accessibilityRole="button" style={styles.stat}>
            <AppText size={fontSize.h4} weight="extrabold" color={colors.textOnPrimary} center>
              {ordersCount === null ? '—' : ar(ordersCount)}
            </AppText>
            <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted} center>
              أوردر
            </AppText>
          </Pressable>
          <Pressable onPress={() => router.push('/points')} accessibilityRole="button" style={styles.stat}>
            <AppText size={fontSize.h4} weight="extrabold" color={colors.accent} center>
              {ar(points)}
            </AppText>
            <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted} center>
              نقطة
            </AppText>
          </Pressable>
          <View style={styles.stat}>
            <AppText size={fontSize.h4} weight="extrabold" color={colors.textOnPrimary} center>
              {memberSince(user?.createdAt)}
            </AppText>
            <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted} center>
              معانا من
            </AppText>
          </View>
        </View>
      </Header>
      <View style={styles.body}>
        <Card padding={spacing.xl} gap={spacing.lg}>
          <View style={styles.cardHead}>
            <AppText size={fontSize.lg} weight="extrabold">
              بياناتي
            </AppText>
            <Button
              variant="outline"
              title="تعديل"
              textSize={13}
              textColor={colors.primary}
              onPress={() => router.push('/edit-profile')}
              style={styles.editBtn}
            />
          </View>

          <View style={styles.form}>
            <KeyValueRow label="الاسم" value={name} color={colors.textMuted} valueColor={colors.text} valueWeight="bold" />
            <KeyValueRow
              label="الإيميل"
              color={colors.textMuted}
              value={
                <AppText size={fontSize.body} weight="bold" style={styles.ltr}>
                  {user?.email || '—'}
                </AppText>
              }
            />
            <KeyValueRow label="تاريخ الميلاد" value={birthDateText(user?.birthDate)} color={colors.textMuted} valueColor={colors.text} valueWeight="bold" />
            <KeyValueRow
              label="النوع"
              value={user?.gender === 'male' ? 'ذكر' : user?.gender === 'female' ? 'أنثى' : '—'}
              color={colors.textMuted}
              valueColor={colors.text}
              valueWeight="bold"
            />
            <View style={styles.phoneRow}>
              <View style={styles.flex}>
                <AppText size={fontSize.body2} weight="semibold">
                  رقم الموبايل
                </AppText>
                <AppText size={fontSize.body} weight="bold" style={styles.ltr}>
                  {phoneDisplay(phone10)}
                </AppText>
              </View>
              <LinkText weight="bold" size={fontSize.body2} onPress={() => setChangingPhone(true)}>
                غيّره بكود واتساب
              </LinkText>
            </View>
          </View>
        </Card>

        <Card padding={spacing.xl} gap={0} style={styles.menu}>
          <MenuRow
            icon={<PinIcon color={colors.primary} />}
            label="عناويني المحفوظة"
            onPress={() => router.push({ pathname: '/map-pick', params: { mode: 'end' } })}
          />
          <MenuRow icon={<OrdersIcon color={colors.primary} />} label="طلباتي" onPress={() => router.navigate('/orders')} />
          <MenuRow icon={<BellIcon color={colors.primary} />} label="الإشعارات" onPress={() => router.push('/notifications')} />
          <MenuRow icon={<ChatIcon color={colors.primary} />} label="كلّم الدعم (شكاوى ومساعدة)" onPress={() => router.push('/support')} />
          <MenuRow
            icon={<DocIcon color={colors.primary} />}
            label="الشروط والأحكام"
            onPress={() => router.push({ pathname: '/terms', params: { role: 'customer' } })}
            last
          />
        </Card>

        <Button variant="danger" title="تسجيل الخروج" onPress={logout} style={styles.logout} />
        <LinkText weight="regular" size={fontSize.sm} color={colors.textMuted} style={styles.delete} onPress={confirmDeleteAccount}>
          مسح الحساب
        </LinkText>
      </View>

      {changingPhone ? (
        <ChangePhoneSheet
          onClose={() => setChangingPhone(false)}
          onChanged={(u) => {
            setChangingPhone(false);
            void setUser(u);
            showInfo('الرقم اتغيّر', 'من دلوقتي ادخل برقمك الجديد');
          }}
        />
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center' },
  ltr: { writingDirection: 'ltr' },
  topRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  backSpacer: { width: 44 },
  avatar: { borderWidth: 3, borderColor: colors.surface },
  stats: { alignSelf: 'stretch', flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.primaryLight },
  body: { padding: spacing.xxl, gap: spacing.lg },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  editBtn: { height: 36, borderRadius: 10, paddingHorizontal: spacing.xl, borderWidth: 1, borderColor: colors.primary },
  form: { gap: spacing.ml },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ml,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  menu: { paddingVertical: spacing.sm },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.lg },
  menuBorder: { borderBottomWidth: 1, borderBottomColor: colors.dividerLight },
  logout: { borderRadius: radii.input, backgroundColor: colors.surface },
  delete: { alignSelf: 'center' },
});
