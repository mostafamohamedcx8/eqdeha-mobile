import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';

import { fileUrl } from '@/api/config';
import { CheckIcon, InfoIcon, ReceiptIcon } from '@/components/icons';
import {
  AppText,
  Button,
  Card,
  Divider,
  FooterBar,
  InvoiceItemRow,
  KeyValueRow,
  LinkText,
  Notice,
  PhotoPlaceholder,
  ScreenContainer,
  SectionTitle,
  TopBar,
} from '@/components/ui';
import { orderLabel, timeText } from '@/features/orders/orderView';
import { useCustomerOrder, useOrderIdParam } from '@/features/orders/useCustomerOrder';
import { colors, fontSize, radii, spacing } from '@/theme';
import { ar, money } from '@/utils/format';
import { goBack } from '@/utils/nav';

/** 14-Invoice (`?id=<order>&invoice=<invoiceId>`): one shop's invoice, for information only. */
export default function InvoiceScreen() {
  const params = useLocalSearchParams<{ id?: string; invoice?: string }>();
  const id = useOrderIdParam(params.id);
  const { order, invoices, error, loading } = useCustomerOrder(id, { poll: false, withInvoices: true });
  const [paperOpen, setPaperOpen] = useState(false);
  const back = () => goBack({ pathname: '/tracking', params: { id: String(id ?? '') } });

  const inv = invoices.find((i) => String(i.id) === params.invoice) ?? invoices[0];

  if (!order || !inv) {
    return (
      <ScreenContainer statusBar="light" header={<TopBar title="الفاتورة" onBack={back} />} contentStyle={styles.body}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <AppText size={fontSize.body} color={error ? colors.dangerText : colors.textMuted} center>
            {error ?? 'الفاتورة دي مبقتش موجودة (المندوب ممكن يكون غيّرها).'}
          </AppText>
        )}
      </ScreenContainer>
    );
  }

  // order of the invoice inside the order: by stop (shops) — anything orders have one invoice
  const of = order.type === 'shops' ? order.stops.length : 1;
  const stop = order.stops.find((s) => s.id === inv.stopId);
  const index = stop?.seq ?? 1;
  const title = inv.shopName ?? 'طلبك';

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title={`فاتورة ${title}`}
          titleSize={19}
          subtitle={of > 1 ? `فاتورة ${ar(index)} من ${ar(of)} · أوردر ${orderLabel(order.orderNumber, order.id)}` : `أوردر ${orderLabel(order.orderNumber, order.id)}`}
          onBack={back}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <View style={styles.actions}>
            <Button title="تمام، رجوع للمتابعة" weight="extrabold" textSize={16} onPress={back} style={[styles.btn, styles.main]} />
            <Button
              variant="secondary"
              title="كلّم المندوب"
              textSize={14}
              onPress={() => router.push({ pathname: '/chat', params: { id: String(order.id) } })}
              style={[styles.btn, styles.side]}
            />
          </View>
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.ml} gap={spacing.md}>
        <PhotoPlaceholder height={170} uri={fileUrl(inv.photoUrl) ?? undefined} caption="صورة الحاجة قدام المحل">
          <View style={styles.stamp}>
            <CheckIcon size={12} color={colors.success} strokeWidth={3} />
            <AppText size={11} color={colors.surface}>
              {`اتصورت في المحل · ${timeText(inv.photoTakenAt)}`}
            </AppText>
          </View>
        </PhotoPlaceholder>
        {inv.receiptPhotoUrl ? (
          <View style={styles.paper}>
            <View style={styles.paperIcon}>
              <ReceiptIcon color={colors.textMuted} strokeWidth={1.8} />
            </View>
            <AppText size={fontSize.body2} color={colors.textMuted} style={styles.flex}>
              المندوب رفع صورة الفاتورة الورقية
            </AppText>
            <LinkText weight="bold" size={fontSize.body2} onPress={() => setPaperOpen(true)}>
              افتحها
            </LinkText>
          </View>
        ) : null}
      </Card>

      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>اللي اتشترى</SectionTitle>
        {inv.items.map((it, i) => (
          <InvoiceItemRow key={`${i}-${it.name}`} name={it.name} price={it.price} tag={it.isSubstitute ? 'بديل' : undefined} />
        ))}
        <Divider />
        <KeyValueRow label={inv.shopName ? 'إجمالي المحل' : 'الإجمالي'} value={money(inv.total)} size={fontSize.xl} weight="extrabold" />
      </Card>

      <Notice icon={<InfoIcon size={20} color={colors.accentIcon} />}>
        <AppText size={fontSize.body2} lineHeight={1.6} color={colors.warningText}>
          الفاتورة دي للعلم، ومش محتاجة موافقة منك، وبتتجمع أوتوماتيك في الفاتورة النهائية. ومن ساعة أول فاتورة مبقاش ينفع تلغي الأوردر. لو في حاجة غلط كلّم المندوب.
        </AppText>
      </Notice>

      <Modal visible={paperOpen} transparent animationType="fade" onRequestClose={() => setPaperOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPaperOpen(false)} accessibilityLabel="اقفل">
          <PhotoPlaceholder height={420} uri={fileUrl(inv.receiptPhotoUrl) ?? undefined} caption="صورة الفاتورة الورقية" style={styles.paperPhoto} />
          <AppText size={fontSize.body2} color={colors.surface} center>
            دوس في أي حتة عشان تقفل
          </AppText>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: spacing.xxl, gap: spacing.lg },
  // bottom-right corner (= start side in RTL)
  stamp: {
    position: 'absolute',
    bottom: 8,
    start: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: colors.text,
  },
  paper: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  paperIcon: { width: 48, height: 48, borderRadius: 10, backgroundColor: colors.neutralBg, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: spacing.md },
  btn: { height: 54, borderRadius: radii.input, paddingHorizontal: spacing.md },
  main: { flex: 2 },
  side: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', padding: spacing.s24, gap: spacing.lg },
  paperPhoto: { alignSelf: 'stretch' },
});
