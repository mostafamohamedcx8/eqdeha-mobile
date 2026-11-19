import { useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import type { PointsHistoryItem, PointsSummary } from '@/api/points';
import { StarFilledIcon } from '@/components/icons';
import { AppText, Button, Card, KeyValueRow, ScreenContainer, TopBar } from '@/components/ui';
import { agoText } from '@/features/notifications/notificationView';
import { orderLabel } from '@/features/orders/orderView';
import { useCourier } from '@/store/courier';
import { usePoints } from '@/store/points';
import { colors, fontSize, radii, spacing } from '@/theme';
import { confirmAction, showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';

type Role = 'customer' | 'courier';

/** "١٥" / "١٫٥" */
const num = (v: number) => ar(Number(v.toFixed(2))).replace('.', '٫');

/** How you earn points, from the server's numbers. */
function rules(s: PointsSummary, role: Role): { label: string; value: string }[] {
  const perFee = s.pointsPerEgp === 1 ? 'نقطة لكل جنيه توصيل' : `${num(s.pointsPerEgp)} نقطة لكل جنيه توصيل`;
  return [
    { label: role === 'courier' ? 'كل مشوار بيتسلّم' : 'كل أوردر بيتسلّم', value: perFee },
    role === 'courier'
      ? { label: 'تقييم ٥ نجوم من العميل', value: `+${ar(s.pointsPer5Star)} نقاط` }
      : { label: 'لما تقيّم المندوب', value: `+${ar(s.pointsPerRating)} نقطة` },
    { label: 'هدايا من الإدارة في المواسم', value: 'حسب العرض' },
  ];
}

function historyTitle(h: PointsHistoryItem, role: Role): string {
  switch (h.reason) {
    case 'delivery':
      return `أوردر ${orderLabel(null, h.orderId ?? undefined)}`;
    case 'rating':
      return role === 'courier' ? 'تقييم ٥ نجوم' : 'قيّمت المندوب';
    case 'redeem':
      return 'استبدلت نقاط';
    case 'gift':
      return 'هدية من الإدارة';
  }
}

/** Courier net position after a redeem: "بقى عليك ٧٠ ج" / "بقالك رصيد ١٠ ج". */
const debtLine = (debt: number) => (debt > 0 ? `بقى عليك ${money(debt)}` : debt < 0 ? `بقالك رصيد ${money(-debt)} بيتخصم منه العمولة الجاية` : 'مبقاش عليك حاجة');

/**
 * Points screen shared by the customer (10-Points) and the courier (32-CPoints): balance, progress to the next
 * redemption, redeem, open discounts (customer), how to earn, history (paged).
 */
export function PointsView({ role, backTo }: { role: Role; backTo: Href }) {
  const { summary, history, loading, loadingMore, redeeming, error, load, loadMore, redeem } = usePoints();
  const applyDebt = useCourier((s) => s.applyDebt);
  const [done, setDone] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!summary) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="نقاطي" onBack={() => goBack(backTo)} />} contentStyle={styles.body}>
        {error ? (
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    );
  }

  const { balance, redeemPoints: goal, redeemValue: reward } = summary;
  const remaining = Math.max(0, goal - balance);
  const toNext = goal > 0 ? ((balance % goal) / goal) * 100 : 0;
  const pct = balance >= goal ? 100 : toNext;

  const doRedeem = () =>
    confirmAction(
      'استبدال النقاط',
      role === 'courier'
        ? `هتستبدل ${ar(goal)} نقطة بـ ${money(reward)} تتخصم من اللي عليك للتطبيق.`
        : `هتستبدل ${ar(goal)} نقطة بخصم ${money(reward)} على توصيل أوردرك الجاي.`,
      'استبدل',
      async () => {
        try {
          const r = await redeem();
          if (role === 'courier' && r.debt != null && r.debtStatus) {
            applyDebt(r.debt, r.debtStatus);
            useCourier.setState({ points: r.balance });
            setDone(`✓ اتخصم ${money(r.value)} من اللي عليك · ${debtLine(r.debt)}`);
          }
          // customer: the new voucher shows in the list below the reward card
        } catch (e) {
          showErrorPopup(errorMessage(e));
        }
      },
    );

  const vouchers = summary.vouchers;

  return (
    <ScreenContainer
      statusBar="light"
      onEndReached={loadMore}
      header={
        <TopBar title="نقاطي" onBack={() => goBack(backTo)} radius={radii.header} paddingBottom={22}>
          <View style={styles.big}>
            <StarFilledIcon size={44} />
            <AppText size={42} weight="extrabold" color={colors.textOnPrimary} lineHeight={1.1}>
              {ar(balance)}
            </AppText>
            <AppText size={fontSize.body} color={colors.textOnPrimaryMuted}>
              نقطة
            </AppText>
          </View>
          <View style={styles.progress}>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.min(100, pct)}%` }]} />
            </View>
            <View style={styles.progressText}>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                {balance >= goal ? 'وصلت للهدف' : `فاضلك ${ar(remaining)} نقطة`}
              </AppText>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                {`${ar(goal)} نقطة = ${money(reward)}`}
              </AppText>
            </View>
          </View>
        </TopBar>
      }
      contentStyle={styles.body}>
      <View style={[styles.reward, summary.canRedeem ? styles.rewardReady : styles.rewardIdle]}>
        <View style={styles.rewardBadge}>
          <AppText size={fontSize.h3} weight="extrabold" color={colors.accentText} lineHeight={1.1}>
            {num(reward)}
          </AppText>
          <AppText size={fontSize.xs} weight="bold" color={colors.accentText} lineHeight={1.1}>
            جنيه
          </AppText>
        </View>
        <View style={styles.flex}>
          <AppText size={fontSize.lg} weight="extrabold">
            {`جمّع ${ar(goal)} نقطة وليك ${money(reward)}`}
          </AppText>
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
            {role === 'courier'
              ? 'بتتخصم من العمولة اللي عليك. لو مفيش عليك حاجة بتبقى رصيد يغطي العمولة الجاية.'
              : 'بتتخصم من سعر التوصيل في أوردرك الجاي (مش من تمن الحاجات).'}
          </AppText>
        </View>
      </View>

      {done ? (
        <View style={styles.done}>
          <AppText size={fontSize.body} weight="bold" lineHeight={1.6} color={colors.successText} center>
            {done}
          </AppText>
        </View>
      ) : null}

      {vouchers.map((v) => (
        <View key={v.id} style={styles.voucher}>
          <AppText size={fontSize.body} weight="bold" lineHeight={1.6} color={colors.successText}>
            {v.status === 'reserved'
              ? `خصم ${money(v.value)} هيتخصم من توصيل أوردر ${orderLabel(null, v.orderId ?? undefined)}`
              : `عندك خصم ${money(v.value)} هيتخصم من توصيل أوردرك الجاي`}
          </AppText>
        </View>
      ))}

      {summary.canRedeem ? (
        <Button title={`استبدل ${ar(goal)} نقطة بـ ${money(reward)}`} weight="extrabold" onPress={doRedeem} loading={redeeming} style={styles.redeem} />
      ) : (
        <View style={styles.notYet}>
          <AppText size={fontSize.md} weight="bold" color={colors.disabledText}>
            {`فاضلك ${ar(remaining)} نقطة وتاخد الـ ${money(reward)}`}
          </AppText>
        </View>
      )}

      <Card padding={spacing.xl} gap={spacing.ml}>
        <AppText size={fontSize.md} weight="extrabold">
          إزاي تجمع نقاط؟
        </AppText>
        {rules(summary, role).map((r) => (
          <KeyValueRow key={r.label} label={r.label} value={r.value} valueWeight="extrabold" valueColor={colors.accentIcon} />
        ))}
      </Card>

      <Card padding={spacing.xl} gap={0} style={styles.historyCard}>
        <AppText size={fontSize.md} weight="extrabold" style={styles.historyTitle}>
          آخر النقاط
        </AppText>
        {history?.length === 0 ? (
          <AppText size={fontSize.body2} color={colors.textMuted} style={styles.historyEmpty}>
            {role === 'courier' ? 'لسه مفيش نقاط. هتاخد نقاط على كل مشوار بيتسلّم.' : 'لسه مفيش نقاط. هتاخد نقاط على كل أوردر بيتسلّم.'}
          </AppText>
        ) : null}
        {(history ?? []).map((h, i, list) => (
          <View key={h.id} style={[styles.historyRow, i < list.length - 1 && styles.historyBorder]}>
            <View>
              <AppText size={fontSize.body} weight="bold">
                {historyTitle(h, role)}
              </AppText>
              <AppText size={fontSize.sm} color={colors.textMuted}>
                {agoText(h.createdAt)}
              </AppText>
            </View>
            <AppText size={fontSize.body} weight="extrabold" color={h.amount >= 0 ? colors.accentIcon : colors.textMuted}>
              {h.amount >= 0 ? `+${ar(h.amount)}` : `−${ar(-h.amount)}`}
            </AppText>
          </View>
        ))}
        {loading || loadingMore ? <ActivityIndicator color={colors.primary} style={styles.historyEmpty} /> : null}
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  big: { alignItems: 'center', gap: spacing.xs },
  progress: { gap: spacing.sm },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.primaryLight, overflow: 'hidden', flexDirection: 'row' },
  fill: { height: '100%', backgroundColor: colors.accent },
  progressText: { flexDirection: 'row', justifyContent: 'space-between' },
  body: { padding: spacing.xxl, gap: spacing.lg },
  reward: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.surface, borderRadius: radii.card },
  rewardReady: { borderWidth: 2, borderColor: colors.accent },
  rewardIdle: { borderWidth: 1, borderColor: colors.divider },
  rewardBadge: { width: 56, height: 56, borderRadius: radii.button, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  redeem: { height: 54 },
  done: { padding: spacing.xl, borderRadius: radii.input, backgroundColor: colors.successBg },
  voucher: { paddingVertical: spacing.lg, paddingHorizontal: spacing.xl, borderRadius: radii.input, backgroundColor: colors.successBg },
  notYet: { height: 54, borderRadius: radii.button, backgroundColor: colors.disabledBg, alignItems: 'center', justifyContent: 'center' },
  historyCard: { paddingVertical: spacing.sm },
  historyTitle: { marginTop: spacing.md, marginBottom: spacing.xxs },
  historyEmpty: { paddingVertical: spacing.lg },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.ml },
  historyBorder: { borderBottomWidth: 1, borderBottomColor: colors.dividerLight },
});
