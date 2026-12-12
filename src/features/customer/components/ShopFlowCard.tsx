import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { reportShopPayment, stopActive, type CustomerOrder, type Invoice, type OrderStop, type ShopFlow } from '@/api/orders';
import { AppText, Button, Card, KeyValueRow, LinkText, PhotoPlaceholder, SectionTitle } from '@/components/ui';
import { minutesLeft, timeText, walletNumberText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { ar, money } from '@/utils/format';
import { copyText } from '@/utils/phone';
import { pickImage } from '@/utils/pickImage';

/** Re-renders every 30 s so "باقي X دقيقة" stays current between the 5 s order refreshes. */
function useMinuteTick() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const minutesWord = (n: number) => (n <= 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : `${ar(n)} ${n <= 10 ? 'دقايق' : 'دقيقة'}`);

type Block = { stop: OrderStop | undefined; flow: ShopFlow };

/**
 * 12-Tracking, restaurant (dashboard shop) orders while the restaurants have them (shop_pending / preparing). One
 * block per restaurant — an order may hold two, or a restaurant + a normal shop:
 *  - waiting for it to accept (no answer: it leaves the order, or the order is cancelled when it was the only one),
 *  - transfer: its invoice + its wallets + optional screenshot + "حوّلت للمحل" (its timer starts once it confirms),
 *  - preparing: about when the food is ready; the courier is sent shortly before (when every restaurant is ready),
 *  - rejected / no answer: it left the order, the order goes on with the other shop.
 */
export function ShopFlowCard({ order, invoices, onChange }: { order: CustomerOrder; invoices: Invoice[]; onChange: (o: CustomerOrder) => void }) {
  const now = useMinuteTick();
  if (order.status !== 'shop_pending' && order.status !== 'preparing') return null;
  const managed = order.stops.filter((st) => st.managed && st.shop);
  // a server from before per-shop blocks: the order-level block for the first stop
  const blocks: Block[] = managed.length
    ? managed.map((st) => ({ stop: st, flow: st.shop as ShopFlow }))
    : order.shop
      ? [{ stop: order.stops[0], flow: order.shop }]
      : [];
  if (!blocks.length) return null;
  const normal = order.stops.find((st) => !st.managed && stopActive(st));
  const twoRestaurants = blocks.length > 1;
  return (
    <>
      {blocks.map((b) => (
        <ShopBlock
          key={b.stop?.id ?? b.flow.shopId}
          order={order}
          block={b}
          invoices={invoices}
          onChange={onChange}
          now={now}
          others={order.stops.filter((st) => st.id !== b.stop?.id && stopActive(st)).map((st) => st.shopName)}
          twoRestaurants={twoRestaurants}
        />
      ))}
      {normal ? (
        <Card padding={spacing.xl} gap={spacing.xs}>
          <AppText size={fontSize.md} weight="extrabold">
            {normal.shopName}
          </AppText>
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
            المندوب هيشتري طلبك من المحل ده وهو في الطريق، بعد ما المطعم يجهّز
          </AppText>
        </Card>
      ) : null}
    </>
  );
}

function ShopBlock({
  order,
  block,
  invoices,
  onChange,
  now,
  others,
  twoRestaurants,
}: {
  order: CustomerOrder;
  block: Block;
  invoices: Invoice[];
  onChange: (o: CustomerOrder) => void;
  now: number;
  others: string[];
  twoRestaurants: boolean;
}) {
  const [proof, setProof] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const s = block.flow;
  const shopName = s.shopName ?? block.stop?.shopName ?? 'المحل';
  const status = s.status ?? (order.status === 'shop_pending' ? 'pending' : 'accepted');
  const goesOn = others.length ? `، والطلب كمّل مع ${others.join(' و')}` : '';

  if (status === 'rejected' || status === 'timed_out' || status === 'dropped') {
    const why =
      status === 'rejected'
        ? `${shopName} رفض الطلب`
        : s.rejectReason === 'shop_payment_timeout'
          ? `${shopName} مأكدش وصول التحويل في الوقت`
          : `${shopName} مردّش على الطلب في الوقت`;
    return (
      <Card padding={spacing.xl} gap={spacing.xs} style={styles.left}>
        <AppText size={fontSize.md} weight="extrabold" color={colors.dangerText}>
          {`${why}${goesOn}`}
        </AppText>
        {status === 'rejected' && s.rejectReason ? (
          <AppText size={fontSize.body2} color={colors.textMuted}>
            {s.rejectReason}
          </AppText>
        ) : null}
        {others.length ? (
          <AppText size={fontSize.sm} color={colors.textMuted}>
            سعر التوصيل اتحسب من جديد على المحلات اللي فاضلة
          </AppText>
        ) : null}
      </Card>
    );
  }

  if (status === 'pending') {
    const left = minutesLeft(s.shopDeadlineAt, now);
    const within = left > 0 ? ` خلال ${minutesWord(left)}` : '';
    return (
      <Card padding={spacing.xl} gap={spacing.md}>
        <View style={styles.row}>
          <ActivityIndicator color={colors.primary} />
          <AppText size={fontSize.md} weight="extrabold" style={styles.flex}>
            {`طلبك وصل ${shopName}، مستنيين يوافق`}
          </AppText>
        </View>
        <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
          {twoRestaurants
            ? `أول ما يوافق هيقولك الأكل هيخلص إمتى. لو مردّش${within} هيتشال من الطلب، والطلب يكمّل مع المطعم التاني.`
            : `أول ما يوافق هيقولك الأكل هيخلص إمتى. لو مردّش${within} الطلب بيتلغي لوحده.`}
        </AppText>
      </Card>
    );
  }

  // accepted
  const stopId = block.stop?.id;
  const total = invoices.filter((i) => stopId == null || i.stopId === stopId).reduce((t, i) => t + i.total, 0);
  if (order.paymentMethod === 'transfer' && !s.paidAt) {
    const send = async () => {
      if (sending) return;
      setSending(true);
      try {
        onChange(await reportShopPayment(order.id, proof, s.stopId ?? stopId));
        setProof(null);
      } catch (e) {
        showErrorPopup(errorMessage(e));
      } finally {
        setSending(false);
      }
    };
    const wallets = [
      s.walletVodafoneCash ? { label: 'فودافون كاش', number: s.walletVodafoneCash } : null,
      s.walletInstapay ? { label: 'إنستاباي', number: s.walletInstapay } : null,
    ].filter((w): w is { label: string; number: string } => w != null);
    return (
      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>{`${shopName} وافق · حوّل تمن الأكل`}</SectionTitle>
        <KeyValueRow label={`المطلوب تحويله لـ${shopName}`} value={money(total)} size={fontSize.lg} weight="extrabold" />
        {wallets.length ? (
          wallets.map((w) => (
            <Pressable key={w.label} onPress={() => copyText(w.number)} accessibilityRole="button" style={styles.wallet}>
              <AppText size={fontSize.body2} color={colors.textMuted}>
                {w.label}
              </AppText>
              <AppText size={fontSize.md} weight="extrabold">
                {walletNumberText(w.number)}
              </AppText>
              <AppText size={fontSize.xs} weight="bold" color={colors.primary}>
                انسخ
              </AppText>
            </Pressable>
          ))
        ) : (
          <AppText size={fontSize.body2} color={colors.dangerText}>
            المحل لسه مسجّلش رقم محفظة. كلّم الدعم أو استنى المحل يتواصل معاك.
          </AppText>
        )}
        <AppText size={fontSize.sm} lineHeight={1.6} color={colors.textMuted}>
          {`المحل هيبدأ يحضّر أول ما يتأكد إن الفلوس وصلت (${ar(s.prepMinutes ?? 0)} دقيقة تحضير).`}
        </AppText>
        {s.paymentReportedAt ? (
          <AppText size={fontSize.body} weight="bold" color={colors.successText}>
            {`✓ بلّغت ${shopName} إنك حوّلت · ${timeText(s.paymentReportedAt)} · مستنيين يتأكد`}
          </AppText>
        ) : (
          <>
            {proof ? <PhotoPlaceholder uri={proof} height={160} /> : null}
            <LinkText weight="bold" size={fontSize.body2} onPress={async () => setProof((await pickImage({ source: 'both' })) ?? proof)}>
              {proof ? 'غيّر صورة التحويل' : 'ضيف صورة التحويل (اختياري)'}
            </LinkText>
            <Button title={`حوّلت لـ${shopName}`} weight="extrabold" onPress={send} loading={sending} />
          </>
        )}
      </Card>
    );
  }

  const left = minutesLeft(s.readyAt, now);
  return (
    <Card padding={spacing.xl} gap={spacing.md}>
      <SectionTitle>{`${shopName} بيحضّر طلبك`}</SectionTitle>
      <View style={styles.ready}>
        <AppText size={fontSize.display} weight="extrabold" color={colors.warningText}>
          {left > 0 ? minutesWord(left) : 'قرّب يجهز'}
        </AppText>
        <AppText size={fontSize.body2} color={colors.warningText}>
          {s.readyAt ? `جاهز حوالي ${timeText(s.readyAt)}` : ''}
        </AppText>
      </View>
      <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
        {twoRestaurants
          ? 'المندوب بيتبعتله الطلب لما المطعمين يقربوا يجهزوا، عشان يوصلك سخن من غير ما يستنى.'
          : 'المندوب بيتبعتله الطلب قبل ما الأكل يجهز بشوية، عشان يوصلك سخن من غير ما يستنى في المحل.'}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  left: { opacity: 0.85 },
  wallet: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.input,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ready: { alignItems: 'center', gap: spacing.xs, padding: spacing.lg, borderRadius: radii.input, backgroundColor: colors.warningBg },
});
