import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, formatMoney, shortName } from '@tezfiks/shared';
import {
  AppText,
  Banner,
  Button,
  Card,
  ErrorState,
  Header,
  LoadingState,
  Screen,
  colors,
  errorCodeOf,
  spacing,
  useApi,
  useT,
  useToast,
} from '@tezfiks/mobile';
import { RatingForm } from '../../../components/RatingForm';
import { qk, useAssignment, useRequest } from '../../../data/queries';
import { requestErrorInfo } from '../../../lib/requestErrors';

/** Board 02 C2: rate the handyman once after completion (POST /assignments/:id/rating). */
export default function RateRoute() {
  const { t, locale } = useT();
  const client = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useAssignment(id);
  const req = useRequest(q.data?.requestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = () => router.replace(`/assignment/${id}` as never);

  if (q.isPending) return <LoadingState testID="rate-loading" />;
  if (q.isError || !q.data) {
    return (
      <Screen testID="rate-screen">
        <Header onBack={done} />
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }
  const a = q.data;

  const submit = async (rating: { stars: number; comment?: string }) => {
    setBusy(true);
    setError(null);
    try {
      await client.call(api.assignments.rate, { params: { id: a.id }, body: rating });
      toast.show(t('rate.thanks'), { kind: 'success' });
      void queryClient.invalidateQueries({ queryKey: qk.assignment(a.id) });
      void queryClient.invalidateQueries({ queryKey: qk.request(a.requestId) });
      done();
    } catch (err) {
      if (errorCodeOf(err) === 'ALREADY_RATED') {
        void queryClient.invalidateQueries({ queryKey: qk.assignment(a.id) });
        toast.show(t('common:errors.ALREADY_RATED'));
        done();
        return;
      }
      setError(t(requestErrorInfo(err).messageKey));
    } finally {
      setBusy(false);
    }
  };

  const subtitle = [
    shortName(a.provider.firstName, a.provider.lastName),
    a.provider.trades[0] ?? req.data?.category.name,
    req.data ? t('rate.order', { number: req.data.number }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Board C2: what was paid — job fee, tip (or "—") and the total.
  const paid = a.price ? (
    <Card style={styles.summary} testID="rate-paid">
      {/* "İş haqqı" is the labour alone; materials get their own line (QA TZ-016: 45 + 15 was shown as "İş haqqı 60"). */}
      <PaidLine label={t('tip.workFee')} value={formatMoney(a.price.labor, locale)} />
      {a.price.materials > 0 ? <PaidLine label={t('tip.materials')} value={formatMoney(a.price.materials, locale)} /> : null}
      <PaidLine label={t('tip.tipLine')} value={a.tipAmount ? formatMoney(a.tipAmount, locale) : '—'} />
      <View style={styles.divider} />
      <PaidLine label={t('tip.total')} value={formatMoney(a.price.total + (a.tipAmount ?? 0), locale)} strong />
    </Card>
  ) : null;

  return (
    <Screen scroll edges={['top', 'bottom']} testID="rate-screen">
      <Header onBack={done} />
      {a.rated || (!a.actions.rate && a.status === 'COMPLETED') ? (
        <>
          <Banner tone="success" message={t('rate.already')} testID="rate-done" />
          <Button title={t('pay.toJob')} onPress={done} testID="rate-back" />
        </>
      ) : (
        <RatingForm title={t('rate.done')} subtitle={subtitle} heading={t('rate.title')} submitting={busy} error={error} onSubmit={(r) => void submit(r)} testID="rate-form">
          {paid}
        </RatingForm>
      )}
      <Button variant="ghost" title={t('rate.later')} onPress={() => router.dismissTo('/orders' as never)} testID="rate-later" />
    </Screen>
  );
}

function PaidLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} color={strong ? 'text' : 'textMuted'}>
        {label}
      </AppText>
      <AppText variant="bodyStrong">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { marginBottom: spacing.md },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.xs },
});
