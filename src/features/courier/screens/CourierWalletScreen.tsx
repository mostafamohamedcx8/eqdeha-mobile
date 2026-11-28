import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import {
  type Balance,
  type CommissionPayment,
  getBalance,
  getPayTo,
  type LedgerItem,
  type LedgerType,
  listCommissionPayments,
  type PayTo,
} from '@/api/courier';
import { AppText, BackButton, Card, Header, ScreenContainer } from '@/components/ui';
import { dateText, orderLabel } from '@/features/orders/orderView';
import { CommissionPayCard } from '../components/CommissionPayCard';
import { useCourier } from '@/store/courier';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';

const PAGE = 20;

const TITLES: Record<LedgerType, string> = {
  commission: 'عمولة التطبيق',
  payment: 'سداد عمولة',
  advance: 'سلفة',
  advance_closed: 'قفل السلفة',
  points_redeem: 'استبدال نقاط',
  points_discount: 'خصم نقاط لعميل (التطبيق دفعه)',
};

/** "+١٥ ج" / "−٥ ج" / "٠ ج" — a signed amount. */
const signed = (v: number) => (v > 0 ? `+${money(v)}` : v < 0 ? `−${money(-v)}` : money(0));

/**
 * 30-CWallet (tab: المحفظة): my account with the app — GET /courier/balance.
 * Balance = Σ ledger: each delivery's commission is taken off (negative = I owe the app); customers' points
 * discounts and my point redemptions are added. At minBalance (−debt_limit, e.g. −١٠٠) no new orders until it's
 * paid: transfer to the app's Vodafone Cash / InstaPay (dashboard settings) and upload the screenshot here
 * (CommissionPayCard); the admin confirms it in the dashboard → the debt goes down and the account works again.
 */
export default function CourierWalletScreen() {
  const status = useCourier((s) => s.me?.debtStatus ?? 'ok');
  const loadMe = useCourier((s) => s.loadMe);
  const [data, setData] = useState<Balance | null>(null);
  const [items, setItems] = useState<LedgerItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [payTo, setPayTo] = useState<PayTo | null>(null);
  const [lastPayment, setLastPayment] = useState<CommissionPayment | null>(null);

  const loadPayments = useCallback(() => {
    getPayTo().then(setPayTo).catch(() => {});
    listCommissionPayments(0, 1)
      .then((p) => setLastPayment(p.items[0] ?? null))
      .catch(() => {});
  }, []);

  const reload = useCallback(() => {
    loadMe();
    getBalance(0, PAGE)
      .then((b) => {
        setData(b);
        setItems(b.history.items);
      })
      .catch(() => {});
  }, [loadMe]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadMe();
      loadPayments();
      getBalance(0, PAGE)
        .then((b) => {
          if (!active) return;
          setData(b);
          setItems(b.history.items);
          setError(null);
        })
        .catch((e) => {
          if (active) setError(errorMessage(e));
        });
      return () => {
        active = false;
      };
    }, [loadMe, loadPayments]),
  );

  const more = async () => {
    if (!data?.history.hasNext || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await getBalance(data.history.page + 1, PAGE);
      setData(next);
      setItems((old) => [...old, ...next.history.items.filter((i) => !old.some((o) => o.id === i.id))]);
    } catch {
      // keep what is shown
    } finally {
      setLoadingMore(false);
    }
  };

  const balance = data?.balance ?? 0;
  const min = data?.minBalance ?? -100;
  const pct = balance < 0 && min < 0 ? Math.min(100, (balance / min) * 100) : 0;
  const blocked = status !== 'ok';

  return (
    <ScreenContainer
      statusBar="light"
      onEndReached={more}
      header={
        <Header paddingTop={48} paddingBottom={18} paddingHorizontal={spacing.xxl} radius={26} gap={spacing.lg}>
          <View style={styles.topRow}>
            <BackButton onPress={() => router.navigate('/courier-home')} />
            <AppText size={fontSize.h3} weight="bold" color={colors.textOnPrimary} style={styles.flex}>
              محفظتي
            </AppText>
          </View>
          <View style={styles.balanceBlock}>
            <AppText size={fontSize.body2} color={colors.textOnPrimaryMuted}>
              {balance < 0 ? 'رصيدك مع التطبيق (عمولة عليك)' : 'رصيدك مع التطبيق'}
            </AppText>
            {data ? (
              <AppText size={38} weight="extrabold" lineHeight={1.2} color={blocked ? colors.dangerSoft : colors.textOnPrimary}>
                {signed(balance)}
              </AppText>
            ) : (
              <ActivityIndicator color={colors.textOnPrimary} />
            )}
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%`, backgroundColor: pct >= 80 ? colors.danger : colors.accent }]} />
            </View>
            <View style={styles.trackLabels}>
              <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted}>
                ٠
              </AppText>
              <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted}>
                {`الحساب بيقف عند −${ar(Math.abs(min))} ج`}
              </AppText>
            </View>
          </View>
        </Header>
      }
      contentStyle={styles.body}>
      {blocked ? (
        <View style={styles.stopped}>
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.dangerDeep}>
            <AppText size={fontSize.body2} weight="bold" color={colors.dangerDeep}>
              حسابك واقف.
            </AppText>{' '}
            {status === 'suspended_pending'
              ? 'عمولة الأوردر اللي معاك هتوصّل رصيدك للحد. كمّله، ومش هتشوف أوردرات جديدة لحد ما تسدد العمولة.'
              : 'رصيدك وصل للحد. سدّد العمولة وارفع صورة التحويل تحت، وأول ما الإدارة تأكدها حسابك يرجع يشتغل.'}
          </AppText>
        </View>
      ) : null}

      <Card padding={spacing.xl} gap={spacing.md}>
        <AppText size={fontSize.lg} weight="extrabold">
          الرصيد بيتحسب إزاي؟
        </AppText>
        <AppText size={fontSize.body2} lineHeight={1.7} color={colors.textMuted}>
          مع كل أوردر بتسلّمه، عمولة التطبيق بتتخصم من رصيدك (بالسالب). لو العميل استخدم نقاطه في التوصيل، التطبيق بيدفعلك
          الخصم ده في رصيدك. لو رصيدك لسه قبل الحد تقدر تاخد أوردر أخير حتى لو عمولته هتعدّي الحد، وبعده الحساب بيقف لحد ما
          تسدد وترفع صورة التحويل والإدارة تأكدها.
        </AppText>
      </Card>

      <CommissionPayCard
        payTo={payTo}
        debt={Math.max(0, -balance)}
        last={lastPayment}
        onSent={(p) => {
          setLastPayment(p);
          reload();
        }}
      />

      <AppText size={fontSize.lg} weight="extrabold">
        حركة الرصيد
      </AppText>
      {error ? (
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {error}
        </AppText>
      ) : null}
      {data && items.length === 0 ? (
        <AppText size={fontSize.body2} color={colors.textMuted} center>
          لسه مفيش حركة على رصيدك. أول ما تسلّم أوردر هتظهر هنا.
        </AppText>
      ) : null}
      {items.map((i) => (
        <View key={i.id} style={styles.row}>
          <View style={styles.flex}>
            <AppText size={fontSize.body} weight="bold">
              {TITLES[i.type] ?? i.type}
            </AppText>
            <AppText size={fontSize.sm} color={colors.textMuted}>
              {[i.orderId ? `أوردر ${orderLabel(null, i.orderId)}` : '', dateText(i.createdAt)].filter(Boolean).join(' · ')}
            </AppText>
          </View>
          <AppText size={fontSize.md} weight="extrabold" color={i.amount < 0 ? colors.dangerText : colors.successText}>
            {signed(i.amount)}
          </AppText>
        </View>
      ))}
      {loadingMore ? <ActivityIndicator color={colors.primary} /> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  body: { padding: spacing.xl, gap: spacing.lg },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  balanceBlock: { alignItems: 'center', gap: spacing.xs },
  track: { alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: colors.primaryLight, overflow: 'hidden', flexDirection: 'row' },
  fill: { height: '100%' },
  trackLabels: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
  stopped: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.input,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
});
