import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { fileUrl } from '@/api/config';
import { getReviews, getReviewSummary, type ReviewFilter, type ReviewItem, type ReviewSummary } from '@/api/reviews';
import { CheckIcon } from '@/components/icons';
import { AppText, Avatar, BackButton, Card, Header, OptionButton, ScreenContainer, SectionTitle, StarRow } from '@/components/ui';
import { agoText } from '@/features/notifications/notificationView';
import { courierView } from '@/features/orders/orderView';
import { useSession } from '@/store/session';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, rating } from '@/utils/format';
import { goBack } from '@/utils/nav';

const PAGE_SIZE = 20;
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** "2026-03-14" → "مارس ٢٠٢٦" */
function monthYear(date: string): string {
  const [y, m] = date.split('-').map(Number);
  return y && m ? `${MONTHS[m - 1]} ${ar(y)}` : '';
}

type ListState = { items: ReviewItem[]; page: number; hasNext: boolean; loading: boolean; error: string | null };

/**
 * 19-CourierReviews. Customer: `?courier=<id>` → GET /couriers/{id}/reviews…; courier: their own reviews
 * (GET /courier/me/reviews…). Summary (stats, stars, tags) + the list filtered all / positive / negative, paged.
 */
export default function CourierReviewsScreen() {
  const params = useLocalSearchParams<{ courier?: string }>();
  const role = useSession((s) => s.user?.role);
  const mine = role === 'courier';
  const courierId = mine ? null : Number(params.courier) || null;
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [list, setList] = useState<ListState>({ items: [], page: 0, hasNext: false, loading: true, error: null });
  const request = useRef(0);
  const missing = !mine && courierId == null;

  useEffect(() => {
    if (missing) return;
    let active = true;
    getReviewSummary(courierId)
      .then((s) => active && setSummary(s))
      .catch((e) => active && setSummaryError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [courierId, missing]);

  /** page 0 replaces the list (filter changed); answers of an older filter are ignored. */
  const fetchPage = useCallback(
    async (page: number) => {
      if (missing) return;
      const id = ++request.current;
      setList((s) => ({ ...s, loading: true, ...(page === 0 ? { error: null } : {}) }));
      try {
        const res = await getReviews(courierId, filter, page, PAGE_SIZE);
        if (id !== request.current) return;
        setList((s) => ({
          items: page === 0 ? res.items : [...s.items, ...res.items.filter((n) => !s.items.some((o) => o.id === n.id))],
          page: res.page,
          hasNext: res.hasNext,
          loading: false,
          error: null,
        }));
      } catch (e) {
        if (id !== request.current) return;
        setList((s) => ({ ...s, loading: false, error: page === 0 ? errorMessage(e) : s.error }));
      }
    },
    [courierId, filter, missing],
  );

  useEffect(() => {
    fetchPage(0);
  }, [fetchPage]);

  const loadMore = () => {
    if (list.hasNext && !list.loading) fetchPage(list.page + 1);
  };

  const back = () => goBack(mine ? '/courier-account' : '/home');
  const c = summary
    ? courierView({
        id: summary.courierId,
        name: summary.name,
        photoUrl: summary.photoUrl,
        ratingAvg: summary.ratingAvg,
        ratingCount: summary.ratingCount,
        vehicleType: summary.vehicleType,
        vehicleColor: summary.vehicleColor,
        plateNumber: null,
      })
    : null;
  const total = summary?.ratingCount ?? 0;
  const completion = summary?.completionRate != null ? `${ar(Math.round(summary.completionRate * 100))}٪` : '—';

  return (
    <ScreenContainer
      statusBar="light"
      onEndReached={loadMore}
      header={
        <Header paddingTop={50} paddingBottom={22} paddingHorizontal={spacing.xxl} radius={radii.header} gap={spacing.ml} center>
          <View style={styles.backRow}>
            <BackButton onPress={back} />
          </View>
          {c && summary ? (
            <>
              <Avatar initial={c.initial} uri={fileUrl(summary.photoUrl)} bg={c.avatarBg} fg={c.avatarFg} size={84} fontSize={32} style={styles.avatar} />
              <View style={styles.center}>
                <AppText size={21} weight="extrabold" color={colors.textOnPrimary}>
                  {mine ? 'تقييماتك' : c.name}
                </AppText>
                <View style={styles.verified}>
                  <CheckIcon size={14} color={colors.success} strokeWidth={3} />
                  <AppText size={fontSize.sm} weight="bold" color={colors.textOnPrimary}>
                    {mine ? 'بياناتك اتراجعت من الإدارة' : 'بياناته اتراجعت من الإدارة'}
                  </AppText>
                </View>
                <AppText size={fontSize.body2} color={colors.textOnPrimaryMuted}>
                  {`${c.vehicle} · معانا من ${monthYear(summary.memberSince)}`}
                </AppText>
              </View>
              <View style={styles.stats}>
                {[
                  { v: total > 0 ? rating(c.rating) : '—', l: 'التقييم' },
                  { v: ar(summary.deliveredOrders), l: 'مشوار' },
                  { v: completion, l: 'كمّل أوردراته' },
                ].map((s) => (
                  <View key={s.l} style={styles.stat}>
                    <AppText size={fontSize.h4} weight="extrabold" color={colors.textOnPrimary} center>
                      {s.v}
                    </AppText>
                    <AppText size={fontSize.xs} color={colors.textOnPrimaryMuted} center>
                      {s.l}
                    </AppText>
                  </View>
                ))}
              </View>
            </>
          ) : summaryError || missing ? (
            <AppText size={fontSize.body} color={colors.textOnPrimary} center>
              {missing ? 'مفيش مندوب محدد.' : summaryError}
            </AppText>
          ) : (
            <ActivityIndicator color={colors.textOnPrimary} />
          )}
        </Header>
      }
      contentStyle={styles.body}>
      {summary ? (
        <>
          <Card padding={spacing.xl} style={styles.summary}>
            <View style={styles.bigRating}>
              <AppText size={38} weight="extrabold" lineHeight={1.1}>
                {total > 0 ? rating(summary.ratingAvg ?? 0) : '—'}
              </AppText>
              <StarRow count={Math.round(summary.ratingAvg ?? 0)} />
              <AppText size={fontSize.sm} color={colors.textMuted}>
                {total > 0 ? `${ar(total)} تقييم` : 'لسه مفيش تقييمات'}
              </AppText>
            </View>
            <View style={styles.bars}>
              {summary.starsDistribution.map((d) => (
                <View key={d.stars} style={styles.barRow}>
                  <AppText size={fontSize.sm} color={colors.textMuted} style={styles.barN}>
                    {ar(d.stars)}
                  </AppText>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${total ? Math.round((d.count / total) * 100) : 0}%` }]} />
                  </View>
                  <View style={styles.barCount}>
                    <AppText size={fontSize.sm} color={colors.textMuted}>
                      {ar(d.count)}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
          </Card>

          {summary.tagCounts.some((t) => t.count > 0) ? (
            <Card padding={spacing.xl} gap={spacing.ml}>
              <SectionTitle>{mine ? 'الناس قالوا عنك' : 'الناس قالوا عنه'}</SectionTitle>
              <View style={styles.tags}>
                {summary.tagCounts
                  .filter((t) => t.count > 0)
                  .map((t) => (
                    <View key={t.code} style={styles.tag}>
                      <AppText size={fontSize.body2} weight="bold" color={colors.successText}>
                        {`${t.label} · ${ar(t.count)}`}
                      </AppText>
                    </View>
                  ))}
              </View>
            </Card>
          ) : null}
        </>
      ) : null}

      <View style={styles.filters}>
        {(
          [
            ['all', 'الكل'],
            ['positive', 'الإيجابية'],
            ['negative', 'السلبية'],
          ] as const
        ).map(([v, l]) => (
          <OptionButton key={v} size="xs" label={l} selected={filter === v} onPress={() => setFilter(v)} />
        ))}
      </View>

      {list.error ? (
        <AppText size={fontSize.body2} color={colors.dangerText} center>
          {list.error}
        </AppText>
      ) : null}
      {!list.loading && !list.error && list.items.length === 0 ? (
        <AppText size={fontSize.body2} color={colors.textMuted} center style={styles.empty}>
          {filter === 'all' ? 'لسه مفيش تقييمات.' : 'مفيش تقييمات من النوع ده.'}
        </AppText>
      ) : null}

      {list.items.map((rv) => {
        const good = rv.stars >= 4;
        const text = rv.comment?.trim() || rv.tags.map((t) => t.label).join(' · ');
        return (
          <Card key={rv.id} radius={radii.button} padding={spacing.lg} gap={spacing.sm} style={styles.review}>
            <View style={styles.reviewHead}>
              <Avatar initial={rv.customerName.trim().charAt(0)} size={36} fontSize={14} bg={colors.neutralBg} fg={colors.textMuted} />
              <View style={styles.flex}>
                <AppText size={fontSize.body} weight="bold">
                  {rv.customerName}
                </AppText>
                <AppText size={fontSize.xs} color={colors.placeholder}>
                  {agoText(rv.createdAt)}
                </AppText>
              </View>
              <View style={[styles.badge, good ? styles.badgeGood : styles.badgeBad]}>
                <AppText size={fontSize.sm} weight="extrabold" color={good ? colors.warningText : colors.textMuted}>
                  {`${ar(rv.stars)} ★`}
                </AppText>
              </View>
            </View>
            {text ? (
              <AppText size={fontSize.body} lineHeight={1.6}>
                {text}
              </AppText>
            ) : null}
          </Card>
        );
      })}
      {list.loading ? <ActivityIndicator color={colors.primary} /> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', gap: spacing.xs },
  backRow: { alignSelf: 'stretch', flexDirection: 'row' },
  avatar: { marginTop: -20, borderWidth: 3, borderColor: colors.surface },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.ml,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryLight,
  },
  stats: { alignSelf: 'stretch', flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.primaryLight },
  body: { padding: spacing.xxl, gap: spacing.lg },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxl },
  bigRating: { minWidth: 80, alignItems: 'center', gap: spacing.xxs },
  bars: { flex: 1, gap: spacing.xs },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  barN: { width: 10 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.neutralBg, overflow: 'hidden', flexDirection: 'row' },
  barFill: { height: '100%', borderRadius: 4, backgroundColor: colors.accent },
  // text-align: left in the design = the end side in RTL
  barCount: { width: 26, alignItems: 'flex-end' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tag: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, borderRadius: radii.pill, backgroundColor: colors.successBg },
  filters: { flexDirection: 'row', gap: spacing.sm },
  empty: { paddingVertical: spacing.xxl },
  review: { paddingHorizontal: spacing.xl },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  badge: { paddingHorizontal: spacing.md, paddingVertical: spacing.xxs, borderRadius: 8 },
  badgeGood: { backgroundColor: colors.accentLight },
  badgeBad: { backgroundColor: colors.neutralBg },
});
