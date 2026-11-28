import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { getOrder, type CustomerOrder } from '@/api/orders';
import { reportProblem, type ProblemType } from '@/api/support';
import { AppText, Button, Card, FooterBar, OptionButton, ScreenContainer, SectionTitle, TextArea, TopBar } from '@/components/ui';
import { orderLabel } from '@/features/orders/orderView';
import { colors, fontSize, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { goBack } from '@/utils/nav';

import { orderTitle, PROBLEM_TYPES } from '../supportView';

/** `/support-new?order=<id>`: a new message to support about one order (= a problem report). */
export default function SupportNewScreen() {
  const { order: param } = useLocalSearchParams<{ order?: string }>();
  const orderId = Number(param);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [type, setType] = useState<ProblemType | null>(null);
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    getOrder(orderId).then(setOrder).catch(() => {});
  }, [orderId]);

  const send = async () => {
    setSubmitted(true);
    if (!type || !text.trim() || sending || !orderId) return;
    setSending(true);
    try {
      const created = await reportProblem(orderId, type, text.trim());
      router.replace({ pathname: '/support-ticket', params: { id: String(created.id) } });
    } catch (e) {
      showErrorPopup(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScreenContainer
      statusBar="light"
      header={
        <TopBar
          title="رسالة للدعم"
          subtitle={order ? `أوردر ${orderLabel(order.orderNumber, order.id)} · ${orderTitle(order)}` : undefined}
          onBack={() => goBack('/support')}
        />
      }
      footer={
        <FooterBar paddingTop={12} paddingBottom={28}>
          <Button title="ابعت للدعم" weight="extrabold" onPress={send} loading={sending} />
        </FooterBar>
      }
      contentStyle={styles.body}>
      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>إيه المشكلة؟</SectionTitle>
        <View style={styles.types}>
          {PROBLEM_TYPES.map((t) => (
            <OptionButton key={t.value} label={t.label} selected={type === t.value} onPress={() => setType(t.value)} size="sm" style={styles.type} />
          ))}
        </View>
        {submitted && !type ? (
          <AppText size={fontSize.sm} color={colors.dangerText}>
            اختار نوع المشكلة
          </AppText>
        ) : null}
      </Card>
      <Card padding={spacing.xl} gap={spacing.ml}>
        <SectionTitle>احكيلنا اللي حصل</SectionTitle>
        <TextArea
          rows={5}
          value={text}
          onChangeText={setText}
          maxLength={500}
          accessibilityLabel="احكيلنا اللي حصل"
          placeholder="مثلاً: المندوب جاب لبن ناقص علبة، والفاتورة فيها ٣"
          error={submitted && !text.trim() ? 'اكتب المشكلة عشان الدعم يفهمها' : null}
        />
        <AppText size={fontSize.sm} color={colors.textMuted}>
          الدعم هيرد عليك في المحادثة دي، وهيوصلك إشعار أول ما يرد.
        </AppText>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, padding: spacing.lg },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  type: { flexGrow: 1, flexBasis: '45%' },
});
