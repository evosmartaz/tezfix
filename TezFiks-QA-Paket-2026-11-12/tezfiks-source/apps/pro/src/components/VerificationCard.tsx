import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatDateTime, type VerificationStatus } from '@tezfiks/shared';
import { AppText, Button, Card, Timeline, colors, spacing, useT } from '@tezfiks/mobile';
import { SupportActions } from './SupportActions';

export interface VerificationCardProps {
  status: VerificationStatus | 'NONE';
  rejectReason?: string | null;
  /** Why an admin blocked the account (board U-A3 "Səbəb" row, UX-P10). */
  blockedReason?: string | null;
  attemptsLeft24h?: number | null;
  subject?: 'HANDYMAN' | 'COMPANY';
  onStartKyc?: () => void;
  /** When the documents were sent ("Qeydiyyat tamamlandı 12.11, 10:20"). */
  submittedAt?: string | null;
  /** "Statusu yenilə" under the pending card (UX-P10). */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Shows "Dəstəyə yaz" / "Zəng et" inside the card area (screens with a pinned footer render SupportActions there). */
  support?: boolean;
  testID?: string;
}

function Hero({ icon, danger, title, body }: { icon: React.ComponentProps<typeof Ionicons>['name']; danger?: boolean; title: string; body: string }) {
  return (
    <View style={styles.hero}>
      <View style={[styles.iconCircle, danger ? styles.iconDanger : null]}>
        <Ionicons name={icon} size={30} color={danger ? colors.danger : colors.text} />
      </View>
      {/* Boards U-A2 / U-A3: H1 centred title, muted body text. */}
      <AppText variant="h1" align="center" accessibilityRole="header" style={styles.heroTitle}>
        {title}
      </AppText>
      <AppText variant="body" color="textMuted" align="center" style={styles.heroBody}>
        {body}
      </AppText>
    </View>
  );
}

/**
 * Verification state of a handyman or a company: pending (board U-A2 "Sənədləriniz yoxlanılır": steps, "Statusu
 * yenilə", support), rejected with reason + resubmit, blocked (U-A3: what it means, the admin's reason and how to reach
 * support) and draft. A block has no end date (an admin lifts it), so the board's start/end rows are not shown.
 */
export function VerificationCard({
  status,
  rejectReason,
  blockedReason,
  attemptsLeft24h,
  subject = 'HANDYMAN',
  onStartKyc,
  submittedAt,
  onRefresh,
  refreshing,
  support,
  testID = 'verification-card',
}: VerificationCardProps) {
  const { t } = useT();
  if (status === 'APPROVED') return null;
  if (status === 'PENDING_REVIEW') {
    return (
      <View testID={`${testID}-pending`}>
        <Hero
          icon="time-outline"
          title={t('verification.pendingHeading')}
          body={t(subject === 'COMPANY' ? 'verification.pendingBodyCompany' : 'verification.pendingBody')}
        />
        <Card style={styles.block}>
          <Timeline
            steps={[
              { key: 'submitted', label: t('verification.steps.submitted'), time: submittedAt ? formatDateTime(submittedAt) : null, state: 'done' },
              { key: 'review', label: t('verification.steps.review'), state: 'current' },
              { key: 'approved', label: t('verification.steps.approved'), state: 'pending' },
            ]}
            testID={`${testID}-steps`}
          />
        </Card>
        {onRefresh ? (
          <Button
            variant="outline"
            title={t('verification.refresh')}
            onPress={onRefresh}
            loading={refreshing}
            style={styles.block}
            testID={`${testID}-refresh`}
          />
        ) : null}
        {support ? <SupportActions kind="pending" testID={`${testID}-support`} /> : null}
      </View>
    );
  }
  if (status === 'REJECTED') {
    const canRetry = attemptsLeft24h === null || attemptsLeft24h === undefined || attemptsLeft24h > 0;
    return (
      <Card testID={`${testID}-rejected`} style={styles.danger}>
        <AppText variant="bodyStrong" color="danger">
          {t('verification.rejectedTitle')}
        </AppText>
        {rejectReason ? (
          <AppText variant="small" style={styles.body} testID={`${testID}-reason`}>
            {t('verification.reason', { reason: rejectReason })}
          </AppText>
        ) : null}
        {canRetry ? (
          <View style={styles.action}>
            <Button title={t('verification.resubmit')} onPress={onStartKyc} testID={`${testID}-resubmit`} />
            {attemptsLeft24h !== null && attemptsLeft24h !== undefined ? (
              <AppText variant="caption" color="textMuted" style={styles.body}>
                {t('verification.attemptsLeft', { count: attemptsLeft24h })}
              </AppText>
            ) : null}
          </View>
        ) : (
          <AppText variant="small" color="textMuted" style={styles.body}>
            {t('verification.limitReached')}
          </AppText>
        )}
      </Card>
    );
  }
  if (status === 'BLOCKED') {
    return (
      <View testID={`${testID}-blocked`}>
        <Hero icon="close" danger title={t('verification.blockedTitle')} body={t('verification.blockedBody')} />
        {blockedReason ? (
          <Card style={styles.block} testID={`${testID}-blocked-reason`}>
            <View style={styles.reasonRow}>
              <AppText variant="body" color="textMuted">
                {t('verification.blockedReasonLabel')}
              </AppText>
              <AppText variant="bodyStrong" align="right" style={styles.reasonValue}>
                {blockedReason}
              </AppText>
            </View>
          </Card>
        ) : null}
        {support ? <SupportActions kind="blocked" testID={`${testID}-support`} /> : null}
      </View>
    );
  }
  // DRAFT / NONE: documents not sent yet
  return (
    <Card testID={`${testID}-draft`}>
      <AppText variant="bodyStrong">{t(subject === 'COMPANY' ? 'verification.draftTitleCompany' : 'verification.draftTitle')}</AppText>
      <AppText variant="small" color="textMuted" style={styles.body}>
        {t('verification.draftBody')}
      </AppText>
      <View style={styles.action}>
        <Button title={t('verification.start')} onPress={onStartKyc} testID={`${testID}-start`} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: spacing.lg, paddingHorizontal: spacing.sm },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  iconDanger: { backgroundColor: colors.dangerSoft },
  heroTitle: { marginTop: spacing.lg },
  heroBody: { marginTop: spacing.sm },
  block: { marginTop: spacing.lg },
  body: { marginTop: spacing.xs },
  action: { marginTop: spacing.md },
  danger: { borderWidth: 1, borderColor: colors.danger },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start' },
  reasonValue: { flex: 1, marginLeft: spacing.lg },
});
