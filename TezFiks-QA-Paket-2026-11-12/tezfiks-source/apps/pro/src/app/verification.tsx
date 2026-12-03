import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@tezfiks/shared';
import { Banner, Button, ErrorState, Header, LoadingState, Screen, errorMessage, spacing, useApi, useSocketEvent, useT } from '@tezfiks/mobile';
import { SupportActions } from '../components/SupportActions';
import { VerificationCard } from '../components/VerificationCard';
import { qk } from '../hooks/queries';

/**
 * Pending / rejected / blocked screen after a KYC submission (boards U-A2, U-A3): "Sənədləriniz yoxlanılır" with the
 * steps and "Statusu yenilə", reason + resubmit, and "Dəstəyə yaz" / "Zəng et" pinned at the bottom (UX-P10).
 */
export default function VerificationStatusScreen() {
  const { t } = useT();
  const client = useApi();
  const params = useLocalSearchParams<{ companyId?: string }>();
  const companyId = typeof params.companyId === 'string' && params.companyId ? params.companyId : null;
  const status = useQuery({
    queryKey: qk.kycStatus(companyId),
    queryFn: () => client.call(api.kyc.status, { query: companyId ? { companyId } : {} }),
    refetchInterval: 30_000,
  });
  useSocketEvent('profile:updated', () => void status.refetch());

  const startKyc = () =>
    router.replace({ pathname: '/kyc', params: companyId ? { subject: 'COMPANY', companyId } : {} } as never);

  const s = status.data?.status;
  const supportKind = s === 'BLOCKED' ? 'blocked' : s === 'PENDING_REVIEW' ? 'pending' : null;

  return (
    <Screen
      scroll
      testID="verification-screen"
      onRefresh={() => void status.refetch()}
      refreshing={status.isRefetching}
      footer={supportKind ? <SupportActions kind={supportKind} testID="verification-support" /> : undefined}
    >
      <Header title={t('verification.title')} />
      {status.isLoading ? <LoadingState /> : null}
      {status.isError ? <ErrorState error={status.error} message={errorMessage(t, status.error)} onRetry={() => void status.refetch()} /> : null}
      {status.data ? (
        <View style={styles.gap}>
          {status.data.status === 'APPROVED' ? (
            <Banner tone="success" message={t('verification.approved')} testID="verification-approved" />
          ) : (
            <VerificationCard
              status={status.data.status}
              rejectReason={status.data.rejectReason}
              blockedReason={status.data.blockedReason}
              attemptsLeft24h={status.data.attemptsLeft24h}
              subject={companyId ? 'COMPANY' : 'HANDYMAN'}
              onStartKyc={startKyc}
              submittedAt={status.data.submittedAt}
              // UX-P10: the pending pro can ask for the latest status instead of pulling to refresh.
              onRefresh={status.data.status === 'PENDING_REVIEW' ? () => void status.refetch() : undefined}
              refreshing={status.isRefetching}
            />
          )}
          <Button variant="ghost" title={t('verification.toHome')} onPress={() => router.replace('/')} style={styles.home} testID="verification-home" />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ gap: { marginTop: spacing.sm }, home: { marginTop: spacing.md } });
