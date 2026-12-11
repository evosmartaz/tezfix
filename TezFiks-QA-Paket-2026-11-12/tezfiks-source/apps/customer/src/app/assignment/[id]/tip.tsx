import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, formatMoney } from '@tezfiks/shared';
import { AppText, Avatar, Banner, Button, Card, ErrorState, Header, LoadingState, Screen, colors, spacing, useApi, useT, useToast } from '@tezfiks/mobile';
import { AmountPicker, type AmountValue } from '../../../components/AmountPicker';
import { qk, useAssignment } from '../../../data/queries';
import { useCheckout } from '../../../hooks/useCheckout';
import { useKeyRegistry } from '../../../hooks/useAssignmentLive';
import { PAYMENT_RETURN_URL, SETTLE_MAX_MS, TIP_PRESETS, amountFromPicker, settlePollMs, validatePaymentAmount } from '../../../lib/payments';
import { requestErrorInfo } from '../../../lib/requestErrors';

/** Tip page after an in-app (card) payment (spec 4.5): preset amounts or a custom one, paid through the test checkout. */
export default function TipRoute() {
  const { t, locale } = useT();
  const client = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const keys = useKeyRegistry();
  const checkout = useCheckout();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Card payments complete asynchronously (payment.succeeded): poll for a minute while the job waits for its payment.
  const [checkRound, setCheckRound] = useState(0);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    const timer = setTimeout(() => setExpired(true), SETTLE_MAX_MS);
    return () => clearTimeout(timer);
  }, [checkRound]);
  const q = useAssignment(id, { pollMs: (x) => settlePollMs(x?.status, expired) });
  // UX-C17: no amount is preselected; the customer opts in.
  const [value, setValue] = useState<AmountValue>({ preset: null, custom: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = q.data;

  const next = () => {
    if (a?.actions.rate) router.replace(`/assignment/${id}/rate` as never);
    else router.replace(`/assignment/${id}` as never);
  };

  if (q.isPending) return <LoadingState testID="tip-loading" />;
  if (q.isError || !a) {
    return (
      <Screen testID="tip-screen">
        <Header onBack={next} />
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }

  const amount = amountFromPicker(value);
  // Only an amount that can really be sent counts in the summary: "0,5" or a mistyped number is not a tip (QA TZ-020).
  const tipAmount = amount !== null && !validatePaymentAmount(amount) ? amount : null;

  const send = async () => {
    const problem = validatePaymentAmount(amount);
    setError(problem ? t(problem) : null);
    if (problem || amount === null) return;
    setBusy(true);
    try {
      const res = await client.call(api.assignments.tip, {
        params: { id: a.id },
        body: { amount, returnUrl: PAYMENT_RETURN_URL },
        idempotencyKey: keys.get(`tip-${amount}`),
      });
      keys.settle(`tip-${amount}`);
      const outcome = await checkout.run(res);
      void queryClient.invalidateQueries({ queryKey: qk.assignment(a.id) });
      if (outcome.status === 'SUCCEEDED') {
        toast.show(t('tip.thanks'), { kind: 'success' });
        next();
      } else {
        setError(t(outcome.status === 'FAILED' ? 'pay.failed' : outcome.status === 'CANCELLED' ? 'pay.cancelled' : 'pay.pending'));
      }
    } catch (err) {
      keys.settle(`tip-${amount}`, err);
      setError(t(requestErrorInfo(err).messageKey));
    } finally {
      setBusy(false);
    }
  };

  const p = a.provider;
  return (
    <Screen scroll edges={['top', 'bottom']} testID="tip-screen">
      <Header title={t('tip.title')} />
      <View style={styles.hero}>
        <Ionicons name="checkmark-circle" size={56} color={colors.primary} />
        <AppText variant="body" align="center" style={styles.line}>
          {t('tip.subtitle')}
        </AppText>
        <Avatar uri={p.photo?.url} firstName={p.firstName} lastName={p.lastName} size={56} />
        <AppText variant="h3" style={styles.line}>{`${p.firstName} ${p.lastName}`.trim()}</AppText>
      </View>
      {!a.actions.tip ? (
        <>
          <Banner
            tone="info"
            message={t(a.status !== 'PRICE_PROPOSED' ? 'tip.notAvailable' : expired ? 'pay.checkStopped' : 'pay.checking')}
            testID="tip-unavailable"
          />
          {a.status === 'PRICE_PROPOSED' && expired ? (
            <Button
              variant="outline"
              title={t('pay.checkAgain')}
              onPress={() => {
                setCheckRound((n) => n + 1);
                void q.refetch();
              }}
              testID="tip-recheck"
            />
          ) : null}
        </>
      ) : (
        <>
          {/* Board C2: "Bəxşiş (istəyə bağlı)" card, chips 2 ₼ / 5 ₼ / 10 ₼ / Digər (none preselected, UX-C17). */}
          <Card style={styles.block}>
            <AppText variant="h3" style={styles.cardTitle}>
              {t('tip.optional')}
            </AppText>
            <AmountPicker
              presets={TIP_PRESETS}
              value={value}
              onChange={(v) => {
                setValue(v);
                // The message was about the previous amount (QA TZ-019).
                setError(null);
              }}
              label={t('tip.custom')}
              otherLabel={t('tip.other')}
              error={error}
              testID="tip-amount"
            />
            {/* UX-C18: what was paid for the work, the tip and the sum. */}
            <View style={styles.divider} />
            {/* "İş haqqı" is the labour alone; materials get their own line (QA TZ-016). */}
            {a.price ? <Line label={t('tip.workFee')} value={formatMoney(a.price.labor, locale)} testID="tip-work" /> : null}
            {a.price && a.price.materials > 0 ? (
              <Line label={t('tip.materials')} value={formatMoney(a.price.materials, locale)} testID="tip-materials" />
            ) : null}
            <Line label={t('tip.tipLine')} value={tipAmount ? formatMoney(tipAmount, locale) : '—'} testID="tip-line" />
            {/* "Cəmi ödənildi" is what was paid; with a tip chosen but not sent yet the sum is "with the tip" (QA TZ-020). */}
            {a.price ? (
              <Line
                label={t(tipAmount ? 'tip.totalWithTip' : 'tip.total')}
                value={formatMoney(a.price.total + (tipAmount ?? 0), locale)}
                strong
                testID="tip-total"
              />
            ) : null}
          </Card>
          <Button
            title={amount ? t('tip.send', { amount: formatMoney(amount, locale) }) : t('tracking.tip')}
            onPress={() => void send()}
            loading={busy || checkout.running}
            testID="tip-send"
          />
        </>
      )}
      <View style={styles.gap} />
      <Button variant="ghost" title={t('tip.skip')} onPress={next} testID="tip-skip" />
    </Screen>
  );
}

function Line({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID: string }) {
  return (
    <View style={styles.row} testID={testID}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} color={strong ? 'text' : 'textMuted'}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" color="text">
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginBottom: spacing.lg },
  line: { marginVertical: spacing.sm },
  gap: { height: spacing.sm },
  block: { marginBottom: spacing.lg },
  cardTitle: { marginBottom: spacing.md },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.xs },
});
