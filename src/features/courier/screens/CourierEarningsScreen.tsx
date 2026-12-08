import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { getEarnings, type EarningsBucket, type EarningsPeriod, type EarningsResponse } from '@/api/courier';
import { AppText, BackButton, Button, Card, Header, ScreenContainer, Segmented } from '@/components/ui';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';

const TITLES: Record<EarningsPeriod, string> = {
  today: 'أرباحك النهارده',
  week: 'أرباحك آخر ٧ أيام',
  month: 'أرباحك الشهر ده',
  year: 'أرباحك السنة دي',
};

const EMPTY: Record<EarningsPeriod, string> = {
  today: 'لسه موصّلتش أوردرات النهارده',
  week: 'موصّلتش أوردرات آخر ٧ أيام',
  month: 'موصّلتش أوردرات الشهر ده',
  year: 'موصّلتش أوردرات السنة دي',
};

const DAYS = ['حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** Label under a bar: week → day name, month → day number, year → month name (short). */
function bucketLabel(b: EarningsBucket, period: EarningsPeriod, index: number, count: number): string {
  if (period === 'year') return MONTHS[Number(b.key.slice(5, 7)) - 1].slice(0, 3);
  const day = Number(b.key.slice(8, 10));
  if (period === 'week') return DAYS[new Date(`${b.key}T12:00:00`).getDay()];
  // month: every 5th day + the last one, so the labels never overlap
  return day === 1 || day % 5 === 0 || index === count - 1 ? ar(day) : '';
}

function bucketTitle(b: EarningsBucket, period: EarningsPeriod): string {
  if (period === 'year') return MONTHS[Number(b.key.slice(5, 7)) - 1];
  return `${ar(Number(b.key.slice(8, 10)))} ${MONTHS[Number(b.key.slice(5, 7)) - 1]}`;
}

function dateTime(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });
  const day = d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' });
  return `${day} · ${time}`;
}

/**
 * `/courier-earnings` "أرباحي" (tap on "أرباحك النهارده" in the courier home): what I kept (delivery fee −
 * commission) from the orders I delivered — today / last 7 days / this month / this year — from
 * GET /api/v1/courier/earnings. A bar per day (per month for the year) and the orders, newest first.
 */
export default function CourierEarningsScreen() {
  const [period, setPeriod] = useState<EarningsPeriod>('today');
  const [data, setData] = useState<EarningsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const latest = useRef<EarningsPeriod>(period);

  const load = useCallback(async (p: EarningsPeriod) => {
    latest.current = p;
    setData((d) => (d && d.period === p ? d : null));
    try {
      const r = await getEarnings(p);
      if (latest.current !== p) return; // the courier switched the filter meanwhile
      setData(r);
      setError(null);
    } catch (e) {
      if (latest.current === p) setError(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(period);
    }, [load, period]),
  );

  const choose = (p: EarningsPeriod) => {
    setPicked(null);
    setPeriod(p);
  };

  const buckets = data?.buckets ?? [];
  const max = Math.max(1, ...buckets.map((b) => b.earnings));
  const pickedBucket = buckets.find((b) => b.key === picked) ?? null;

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <Header paddingTop={50} paddingBottom={16} paddingHorizontal={spacing.xxl} radius={0} gap={spacing.xl}>
          <View style={styles.titleRow}>
            <BackButton onPress={() => goBack('/courier-home')} />
            <View style={styles.flex}>
              <AppText size={fontSize.h2} weight="extrabold" color={colors.textOnPrimary}>
                أرباحي
              </AppText>
              <AppText size={fontSize.sm} color={colors.textOnPrimaryMuted}>
                صافي ليك = سعر التوصيل − عمولة التطبيق
              </AppText>
            </View>
          </View>
          <Segmented
            tone="onPrimarySm"
            value={period}
            onChange={choose}
            options={[
              { value: 'today', label: 'النهارده' },
              { value: 'week', label: 'الأسبوع' },
              { value: 'month', label: 'الشهر' },
              { value: 'year', label: 'السنة' },
            ]}
          />
        </Header>
      }
      contentStyle={styles.body}>
      {error ? (
        <View style={styles.empty}>
          <AppText size={fontSize.body} color={colors.dangerText} center>
            {error}
          </AppText>
          <Button title="جرّب تاني" textSize={14} onPress={() => load(period)} style={styles.emptyBtn} />
        </View>
      ) : !data ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : (
        <>
          <Card gap={spacing.md}>
            <AppText size={fontSize.body2} color={colors.textMuted}>
              {TITLES[period]}
            </AppText>
            <AppText size={fontSize.display} weight="extrabold" color={colors.successText}>
              {money(data.earnings)}
            </AppText>
            <View style={styles.statsRow}>
              <Stat label="أوردرات اتسلّمت" value={ar(data.ordersCount)} />
              <Stat label="إجمالي التوصيل" value={money(data.totalFees)} />
              <Stat label="عمولة التطبيق" value={money(data.totalCommission)} />
            </View>
          </Card>

          {buckets.length > 0 ? (
            <Card gap={spacing.md}>
              <AppText size={fontSize.body2} weight="bold">
                {pickedBucket
                  ? `${bucketTitle(pickedBucket, period)}: ${money(pickedBucket.earnings)} · ${ar(pickedBucket.ordersCount)} أوردر`
                  : period === 'year'
                    ? 'أرباحك كل شهر (دوس على الشهر)'
                    : 'أرباحك كل يوم (دوس على اليوم)'}
              </AppText>
              <View style={styles.chart}>
                {buckets.map((b, i) => {
                  const h = b.earnings > 0 ? Math.max(4, (b.earnings / max) * 100) : 2;
                  const on = b.key === picked;
                  return (
                    <Pressable
                      key={b.key}
                      onPress={() => setPicked(on ? null : b.key)}
                      accessibilityRole="button"
                      accessibilityLabel={`${bucketTitle(b, period)}: ${money(b.earnings)}`}
                      style={styles.barCol}>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.bar,
                            { height: `${h}%`, backgroundColor: on ? colors.accent : b.earnings > 0 ? colors.primary : colors.border },
                          ]}
                        />
                      </View>
                      <AppText size={fontSize.xs} color={colors.textMuted} numberOfLines={1}>
                        {bucketLabel(b, period, i, buckets.length)}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          ) : null}

          <AppText size={fontSize.lg} weight="extrabold">
            {`الأوردرات (${ar(data.ordersCount)})`}
          </AppText>
          {data.orders.length === 0 ? (
            <View style={styles.empty}>
              <AppText size={fontSize.lg} weight="bold" center>
                {EMPTY[period]}
              </AppText>
            </View>
          ) : (
            data.orders.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => router.push({ pathname: '/courier-invoice-view', params: { id: String(o.id) } })}
                accessibilityRole="button">
                <Card gap={spacing.sm}>
                  <View style={styles.orderRow}>
                    <AppText size={fontSize.body} weight="bold">
                      {`#${o.orderNumber}`}
                    </AppText>
                    <AppText size={fontSize.lg} weight="extrabold" color={colors.successText}>
                      {money(o.earnings)}
                    </AppText>
                  </View>
                  <View style={styles.orderRow}>
                    <AppText size={fontSize.sm} color={colors.textMuted}>
                      {dateTime(o.deliveredAt)}
                    </AppText>
                    <AppText size={fontSize.sm} color={colors.textMuted}>
                      {`توصيل ${money(o.deliveryFee)} − عمولة ${money(o.commissionAmount)}`}
                    </AppText>
                  </View>
                </Card>
              </Pressable>
            ))
          )}
          {data.ordersCount > data.orders.length ? (
            <AppText size={fontSize.sm} color={colors.textMuted} center>
              {`بنعرض آخر ${ar(data.orders.length)} أوردر بس، والإجمالي فوق محسوب على كل الأوردرات`}
            </AppText>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText size={fontSize.xs} color={colors.textMuted}>
        {label}
      </AppText>
      <AppText size={fontSize.body} weight="extrabold">
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  body: { padding: spacing.xxl, gap: spacing.lg },
  loading: { marginTop: 48 },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, gap: 2, padding: spacing.md, borderRadius: radii.input, backgroundColor: colors.background },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 140, gap: 2 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barTrack: { height: 116, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '70%', maxWidth: 22, borderRadius: 4 },
  orderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  empty: { paddingVertical: 32, paddingHorizontal: spacing.xxl, alignItems: 'center', gap: spacing.md },
  emptyBtn: { height: 44, borderRadius: 12, marginTop: spacing.sm },
});
