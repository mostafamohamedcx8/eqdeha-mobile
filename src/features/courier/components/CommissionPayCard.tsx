import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { type CommissionMethod, type CommissionPayment, type PayTo, submitCommissionPayment } from '@/api/courier';
import { ReceiptIcon } from '@/components/icons';
import { SupportCallButton } from '@/components/SupportCallButton';
import { AppText, Button, Card, ImagePickerBox, OptionButton, TextField } from '@/components/ui';
import { dateText } from '@/features/orders/orderView';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup, showInfo } from '@/utils/alert';
import { ar, money } from '@/utils/format';

const METHOD_LABEL: Record<CommissionMethod, string> = {
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
  cash: 'كاش',
  other: 'تاني',
};

/** "١٢٠٫٥" / "120.5" → 120.5; anything else → NaN. */
function parseAmount(text: string): number {
  const western = text.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.');
  return /^\d+(\.\d{1,2})?$/.test(western) ? Number(western) : NaN;
}

type Props = {
  payTo: PayTo | null;
  /** what I owe now (EGP, > 0) — the default amount */
  debt: number;
  /** my newest payment (pending → wait for the review; rejected → why) */
  last: CommissionPayment | null;
  /** after a successful upload: reload the balance, me and payments */
  onSent: (p: CommissionPayment) => void;
};

/**
 * "سدّد العمولة" on the wallet: the app's Vodafone Cash / InstaPay (from the dashboard settings), then the courier
 * sends the amount + a screenshot of the transfer. The admin confirms it in the dashboard (the debt goes down and the
 * account works again) or rejects it with a reason. One pending payment at a time.
 */
export function CommissionPayCard({ payTo, debt, last, onSent }: Props) {
  const accounts: [CommissionMethod, string][] = [];
  if (payTo?.vodafoneCash) accounts.push(['vodafone_cash', payTo.vodafoneCash]);
  if (payTo?.instapay) accounts.push(['instapay', payTo.instapay]);
  const [method, setMethod] = useState<CommissionMethod | null>(null);
  const [amount, setAmount] = useState<string | null>(null); // null = untouched → the debt
  const [photo, setPhoto] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  const chosen = method ?? accounts[0]?.[0] ?? null;
  const amountText = amount ?? (debt > 0 ? ar(debt) : '');
  const value = parseAmount(amountText);
  const amountError = submitted && !(value > 0) ? 'اكتب المبلغ اللي حوّلته' : null;
  const pending = last?.status === 'pending' ? last : null;

  const send = async () => {
    setSubmitted(true);
    if (!chosen || !(value > 0) || !photo || sending) return;
    setSending(true);
    try {
      const p = await submitCommissionPayment(value, chosen, photo);
      setPhoto(null);
      setAmount(null);
      setSubmitted(false);
      onSent(p);
      showInfo(
        'إثبات الدفع وصل',
        p.advanceAmount
          ? `الإدارة هتراجع التحويل. لحد ما تراجعه اتضافلك سلفة ${money(p.advanceAmount)} عشان تكمّل شغل`
          : 'الإدارة هتراجع التحويل، وأول ما تأكده حسابك هيرجع يشتغل ويوصلك إشعار',
      );
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <Card padding={spacing.xl} gap={spacing.ml}>
      <AppText size={fontSize.lg} weight="extrabold">
        سدّد العمولة
      </AppText>

      {accounts.length === 0 ? (
        <>
          <AppText size={fontSize.body2} lineHeight={1.7} color={colors.textMuted}>
            أرقام التحويل لسه مش متحددة. كلّم الدعم وهيقولك تحوّل فين.
          </AppText>
          <SupportCallButton title="كلّم الدعم" />
        </>
      ) : (
        <>
          <AppText size={fontSize.body2} lineHeight={1.7} color={colors.textMuted}>
            حوّل المبلغ على واحد من دول، وبعدها صوّر شاشة التحويل وابعتها هنا. الإدارة بتراجعها وتنزّل المبلغ من مديونيتك.
          </AppText>
          {accounts.map(([m, account]) => (
            <AccountRow key={m} label={METHOD_LABEL[m]} account={account} />
          ))}
        </>
      )}

      {pending ? (
        <View style={[styles.box, styles.pending]}>
          <AppText size={fontSize.body2} weight="bold" color={colors.warningText}>
            {`إثبات دفع ${money(pending.amount)} (${METHOD_LABEL[pending.method]}) مستني مراجعة الإدارة`}
          </AppText>
          <AppText size={fontSize.sm} color={colors.warningText}>
            {`اتبعت ${dateText(pending.createdAt)}. أول ما الإدارة تراجعه هيوصلك إشعار.`}
          </AppText>
        </View>
      ) : null}

      {last?.status === 'rejected' ? (
        <View style={[styles.box, styles.rejected]}>
          <AppText size={fontSize.body2} weight="bold" color={colors.dangerDeep}>
            {`الإدارة رفضت إثبات دفع ${money(last.amount)}`}
          </AppText>
          {last.rejectReason ? (
            <AppText size={fontSize.sm} color={colors.dangerDeep}>
              {`السبب: ${last.rejectReason}`}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {accounts.length > 0 && !pending ? (
        <>
          <View style={styles.methods}>
            {accounts.map(([m]) => (
              <OptionButton key={m} label={`حوّلت ${METHOD_LABEL[m]}`} selected={chosen === m} onPress={() => setMethod(m)} size="sm" style={styles.method} />
            ))}
          </View>
          <TextField
            label="المبلغ اللي حوّلته (ج)"
            value={amountText}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            error={amountError}
            size="sm"
          />
          <ImagePickerBox
            variant="tile"
            value={photo}
            onChange={setPhoto}
            source="gallery"
            hasError={submitted && !photo}
            icon={<ReceiptIcon size={30} color={colors.primary} />}
            label="ارفع صورة التحويل"
            doneLabel="الصورة جاهزة"
            accessibilityLabel="ارفع صورة شاشة التحويل"
          />
          {submitted && !photo ? (
            <AppText size={fontSize.sm} color={colors.dangerText}>
              لازم صورة التحويل عشان الإدارة تتأكد
            </AppText>
          ) : null}
          <Button title="ابعت إثبات الدفع" weight="extrabold" onPress={send} loading={sending} />
        </>
      ) : null}
    </Card>
  );
}

function AccountRow({ label, account }: { label: string; account: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(account);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <View style={styles.account}>
      <View style={styles.flex}>
        <AppText size={fontSize.sm} color={colors.textMuted}>
          {label}
        </AppText>
        <AppText size={fontSize.md} weight="extrabold" style={styles.ltr} selectable>
          {account}
        </AppText>
      </View>
      <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={`انسخ ${label}`} style={({ pressed }) => [styles.copy, pressed && styles.pressed]}>
        <AppText size={fontSize.sm} weight="bold" color={copied ? colors.successText : colors.primary}>
          {copied ? 'اتنسخ' : 'انسخ'}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  ltr: { writingDirection: 'ltr', textAlign: 'right' },
  pressed: { opacity: 0.7 },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.ml,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  copy: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radii.pill, backgroundColor: colors.primaryTint },
  box: { gap: spacing.xs, padding: spacing.lg, borderRadius: radii.input },
  pending: { backgroundColor: colors.warningBg },
  rejected: { backgroundColor: colors.dangerBg },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  method: { flexGrow: 1, flexBasis: '45%' },
});
