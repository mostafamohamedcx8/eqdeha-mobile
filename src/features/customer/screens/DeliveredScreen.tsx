import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import { getFinalInvoice, rateOrder, type RatingTag } from '@/api/orders';
import { CheckIcon, InfoIcon, StarFilledIcon } from '@/components/icons';
import { AppText, Avatar, Button, FilterChip, LinkText, ScreenContainer, StarRating, TextArea, useDesignInsets } from '@/components/ui';
import { courierView, orderLabel, RATING_TAG_OPTIONS } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { RATING_WORDS } from '@/mocks/orders';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup, showInfo } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { resetTo } from '@/utils/nav';


import { ReceivedCard } from '../components/ReceivedCard';

/** 16-Delivered (`?id=`): done + rate the courier (stars, tags, comment) → POST /orders/{id}/rating. */
export default function DeliveredScreen() {
  const inset = useDesignInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, error, setOrder } = useCustomerOrder(id, { poll: false });
  const [total, setTotal] = useState<number | null>(null);
  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState<RatingTag[]>(['FAST']);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (id == null) return;
    getFinalInvoice(id)
      .then((f) => setTotal(f.total))
      .catch(() => setTotal(null));
  }, [id]);

  if (!order) {
    return (
      <ScreenContainer paddingTop={60} contentStyle={styles.body}>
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

  const c = order.courier ? courierView(order.courier) : null;
  const rated = !!order.ratedAt;
  const paid = order.paidWith ?? order.paymentMethod;

  const finish = () => resetTo('/home');

  const send = async () => {
    if (sending) return;
    setSending(true);
    try {
      const r = await rateOrder(order.id, { stars, tags, comment });
      showInfo('شكراً على تقييمك', r.pointsEarned > 0 ? `اتضافلك ${ar(r.pointsEarned)} نقاط.` : 'رأيك بيفرق معانا.');
      finish();
    } catch (e) {
      // already rated / window closed → nothing more to do here
      if (e instanceof ApiError && (e.code === 'ALREADY_RATED' || e.code === 'RATING_WINDOW_CLOSED')) showErrorPopup(e.message, 'مينفعش تقيّم', finish);
      else showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const toggle = (t: RatingTag) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  return (
    <ScreenContainer
      paddingTop={60}
      contentStyle={styles.body}
      footer={
        <View style={[styles.footer, { paddingBottom: inset.bottom(28) }]}>
          {rated || !c ? (
            <Button title="رجوع للرئيسية" weight="extrabold" onPress={finish} />
          ) : (
            <>
              <Button title="ابعت التقييم" weight="extrabold" onPress={send} loading={sending} />
              <Pressable onPress={finish} accessibilityRole="button" style={styles.later}>
                <AppText size={fontSize.body} weight="bold" color={colors.textMuted}>
                  بعدين
                </AppText>
              </Pressable>
            </>
          )}
        </View>
      }>
      <ReceivedCard order={order} onChange={setOrder} />
      <View style={styles.hero}>
        <View style={styles.ring}>
          <View style={styles.core}>
            <CheckIcon size={32} color={colors.surface} strokeWidth={3} />
          </View>
        </View>
        <AppText size={fontSize.h1} weight="extrabold" center>
          أوردرك وصل، بالهنا
        </AppText>
        <AppText size={fontSize.body} color={colors.textMuted} center>
          {`أوردر ${orderLabel(order.orderNumber, order.id)}${total != null ? ` · دفعت ${money(total)} ${paid === 'cash' ? 'كاش' : 'تحويل'}` : ''}`}
        </AppText>
        <View style={styles.points}>
          <StarFilledIcon size={18} />
          <AppText size={fontSize.body} weight="extrabold" color={colors.warningText}>
            اتضافلك نقاط على الأوردر ده
          </AppText>
        </View>
        <LinkText weight="bold" size={fontSize.body} onPress={() => router.push({ pathname: '/final-invoice', params: { id: String(order.id) } })}>
          شوف الفاتورة
        </LinkText>
      </View>

      {c && !rated ? (
        <View style={styles.rateCard}>
          <Avatar initial={c.initial} uri={c.photo} bg={c.avatarBg} fg={c.avatarFg} size={60} fontSize={24} />
          <AppText size={fontSize.lg} weight="bold">
            {`إيه رأيك في ${c.firstName}؟`}
          </AppText>
          <StarRating value={stars} onChange={setStars} />
          <AppText size={fontSize.body2} weight="bold" color={colors.accentIcon}>
            {RATING_WORDS[stars]}
          </AppText>
          <View style={styles.tags}>
            {RATING_TAG_OPTIONS.map((t) => (
              <FilterChip key={t.code} variant="tag" label={t.label} selected={tags.includes(t.code)} onPress={() => toggle(t.code)} />
            ))}
          </View>
          <View style={styles.comment}>
            <TextArea value={comment} onChangeText={setComment} rows={2} maxLength={300} placeholder="عايز تقول حاجة؟ (اختياري)" accessibilityLabel="تعليق" />
          </View>
        </View>
      ) : rated ? (
        <AppText size={fontSize.body} color={colors.textMuted} center>
          قيّمت المندوب على الأوردر ده، شكراً ليك.
        </AppText>
      ) : null}

      <Pressable
        onPress={() => (id != null ? router.push({ pathname: '/support-new', params: { order: String(id) } }) : router.push('/support'))}
        accessibilityRole="button"
        style={styles.problem}>
        <InfoIcon size={18} color={colors.dangerStrong} />
        <AppText size={fontSize.body} weight="bold" color={colors.dangerStrong}>
          في مشكلة في الأوردر؟
        </AppText>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.s20, paddingBottom: spacing.xxl, gap: spacing.xxl },
  hero: { alignItems: 'center', gap: spacing.ml },
  ring: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.successBg, alignItems: 'center', justifyContent: 'center' },
  core: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  points: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    backgroundColor: colors.accentLight,
  },
  rateCard: { backgroundColor: colors.surface, borderRadius: 20, padding: spacing.s18, alignItems: 'center', gap: spacing.lg },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  comment: { alignSelf: 'stretch' },
  problem: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  footer: { paddingTop: spacing.lg, paddingHorizontal: spacing.xxl, gap: spacing.md },
  later: { height: 40, alignItems: 'center', justifyContent: 'center' },
});
