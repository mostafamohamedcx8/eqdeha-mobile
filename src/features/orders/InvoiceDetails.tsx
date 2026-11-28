import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { fileUrl } from '@/api/config';
import type { Invoice } from '@/api/orders';
import { CheckIcon, InfoIcon, ReceiptIcon } from '@/components/icons';
import { AppText, Card, Divider, InvoiceItemRow, KeyValueRow, LinkText, Notice, PhotoPlaceholder, SectionTitle } from '@/components/ui';
import { timeText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { money } from '@/utils/format';

/**
 * Body of one shop invoice — the same for the customer (14-Invoice) and the courier (courier-invoice-view):
 * the photo of the items at the shop, the paper receipt photo (opens full screen), the items and the total.
 * `replaced` = the chat line pointed at an older upload: this is the version that replaced it.
 */
export function InvoiceDetails({ inv, replaced }: { inv: Invoice; replaced?: boolean }) {
  const [paperOpen, setPaperOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const zoomed = paperOpen ? inv.receiptPhotoUrl : photoOpen ? inv.photoUrl : null;
  const close = () => {
    setPaperOpen(false);
    setPhotoOpen(false);
  };

  return (
    <>
      {replaced ? (
        <Notice icon={<InfoIcon size={20} color={colors.accentIcon} />}>
          <AppText size={fontSize.body2} weight="bold" color={colors.warningText}>
            الفاتورة دي اتعدّلت، ودي النسخة الجديدة
          </AppText>
        </Notice>
      ) : null}

      <Card padding={spacing.ml} gap={spacing.md}>
        {inv.photoUrl ? (
          <Pressable onPress={() => setPhotoOpen(true)} accessibilityRole="button" accessibilityLabel="كبّر صورة الحاجة">
            <PhotoPlaceholder height={170} fit="contain" uri={fileUrl(inv.photoUrl) ?? undefined} caption="صورة الحاجة قدام المحل">
              <View style={styles.stamp}>
                <CheckIcon size={12} color={colors.success} strokeWidth={3} />
                <AppText size={11} color={colors.surface}>
                  {inv.photoTakenAt ? `اتصورت في المحل · ${timeText(inv.photoTakenAt)}` : 'اتصورت في المحل'}
                </AppText>
              </View>
            </PhotoPlaceholder>
          </Pressable>
        ) : (
          // the photo is optional
          <AppText size={fontSize.body2} color={colors.textMuted} center>
            الفاتورة دي اتبعتت من غير صورة
          </AppText>
        )}
        {inv.receiptPhotoUrl ? (
          <View style={styles.paper}>
            <View style={styles.paperIcon}>
              <ReceiptIcon color={colors.textMuted} strokeWidth={1.8} />
            </View>
            <AppText size={fontSize.body2} color={colors.textMuted} style={styles.flex}>
              صورة الفاتورة الورقية
            </AppText>
            <LinkText weight="bold" size={fontSize.body2} onPress={() => setPaperOpen(true)}>
              افتحها
            </LinkText>
          </View>
        ) : null}
      </Card>

      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>اللي اتشترى</SectionTitle>
        {!inv.items.length ? (
          <AppText size={fontSize.body2} color={colors.textMuted}>
            مفيش أصناف في الفاتورة دي
          </AppText>
        ) : null}
        {inv.items.map((it, i) => (
          <InvoiceItemRow key={`${i}-${it.name}`} name={it.name} price={it.price} tag={it.isSubstitute ? 'بديل' : undefined} />
        ))}
        <Divider />
        <KeyValueRow label={inv.shopName ? 'إجمالي المحل' : 'الإجمالي'} value={money(inv.total)} size={fontSize.xl} weight="extrabold" />
      </Card>

      <Modal visible={zoomed != null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="اقفل">
          <PhotoPlaceholder
            height={420}
            fit="contain"
            uri={fileUrl(zoomed) ?? undefined}
            caption={paperOpen ? 'صورة الفاتورة الورقية' : 'صورة الحاجة قدام المحل'}
            style={styles.zoomed}
          />
          <AppText size={fontSize.body2} color={colors.surface} center>
            دوس في أي حتة عشان تقفل
          </AppText>
        </Pressable>
      </Modal>
    </>
  );
}

/**
 * ?invoice= from a chat line → that invoice, or — when it was re-uploaded since — the one that replaced it
 * (`replaced` = true). No ?invoice= → the first one.
 */
export function pickInvoice(invoices: Invoice[], asked: string | undefined): { inv: Invoice | undefined; replaced: boolean } {
  const id = asked ? Number(asked) : null;
  const exact = id != null ? invoices.find((i) => i.id === id) : invoices[0];
  if (exact) return { inv: exact, replaced: false };
  const newer = id != null ? invoices.find((i) => i.replacesId === id) : undefined;
  return { inv: newer, replaced: newer != null };
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', padding: spacing.s24, gap: spacing.lg, borderRadius: radii.card },
  zoomed: { alignSelf: 'stretch' },
});
