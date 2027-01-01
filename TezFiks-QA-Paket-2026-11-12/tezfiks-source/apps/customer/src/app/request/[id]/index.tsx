import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  bakuDayKey,
  formatDateTime,
  formatMoney,
  formatRequestNumber,
  formatTime,
  type CustomerAssignment,
  type RequestDetail,
} from '@tezfiks/shared';
import {
  AppText,
  Avatar,
  Badge,
  Banner,
  BottomSheet,
  Button,
  Card,
  ErrorState,
  Header,
  LoadingState,
  Screen,
  StatusPill,
  Stars,
  colors,
  spacing,
  useApi,
  useT,
  useToast,
} from '@tezfiks/mobile';
import { CategoryIcon } from '../../../components/CategoryIcon';
import { qk, usePublicConfig, useRequest } from '../../../data/queries';
import { addressDetails } from '../../../lib/address';
import {
  assignmentStatusTone,
  cancelFreeKey,
  cancellationSummary,
  cancelledByCustomer,
  chargedCancelCount,
  requestStatusTone,
  showsSearchLink,
  slotStatusTone,
} from '../../../lib/orders';
import { requestErrorInfo } from '../../../lib/requestErrors';

/** Orders detail: status, service, timing, address, description, photos, slots with their assignments, cancel. */
export default function RequestDetailRoute() {
  const { t, locale } = useT();
  const client = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const req = useRequest(id);
  const config = usePublicConfig();
  const [confirm, setConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/orders'));

  if (req.isPending) return <LoadingState testID="request-loading" />;
  if (req.isError || !req.data) {
    return (
      <Screen testID="request-detail-screen">
        <Header onBack={back} />
        <ErrorState error={req.error} onRetry={() => void req.refetch()} />
      </Screen>
    );
  }
  const r = req.data;

  const cancel = async () => {
    setCancelling(true);
    try {
      const updated = await client.call(api.requests.cancel, { params: { id: r.id }, body: {} });
      queryClient.setQueryData(qk.request(r.id), updated);
      void queryClient.invalidateQueries({ queryKey: qk.requestsRoot });
      void queryClient.invalidateQueries({ queryKey: qk.account });
      setConfirm(false);
      toast.show(t('detail.cancelled'), { kind: 'success' });
    } catch (err) {
      toast.show(t(requestErrorInfo(err).messageKey), { kind: 'error' });
      void req.refetch();
    } finally {
      setCancelling(false);
    }
  };

  const details = addressDetails(r.address, t);
  const byId = new Map(r.assignments.map((a) => [a.id, a]));
  const cancelled = cancellationSummary(r);
  const cancelTimeText = cancelled
    ? [
        // Today only the clock time ("14:11"), otherwise date and time.
        bakuDayKey(cancelled.cancelledAt) === bakuDayKey(new Date()) ? formatTime(cancelled.cancelledAt) : formatDateTime(cancelled.cancelledAt),
        cancelled.minutesAfterAccept !== null ? t('detail.afterAccept', { min: cancelled.minutesAfterAccept }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  // UX-C03: the charged penalty comes from the public config (one penalty per handyman cancelled late), never a literal.
  // A zero cancel penalty (admin setting) charged nothing: no "0,00 ₼" penalty line and no "late (charged)" kind.
  const charged = cancelled ? chargedCancelCount(r) : 0;
  const penalty = charged > 0 && config.data && config.data.cancelPenalty > 0 ? charged * config.data.cancelPenalty : null;
  const lateCharged = cancelled?.kind === 'late' && config.data?.cancelPenalty !== 0;
  const freeCancelMin = config.data ? Math.round(config.data.freeCancelSec / 60) : null;

  return (
    <Screen
      scroll
      edges={['top', 'bottom']}
      refreshing={req.isRefetching}
      onRefresh={() => void req.refetch()}
      testID="request-detail-screen"
      // UX-C11: the next steps of a cancelled order are pinned at the bottom.
      footer={
        cancelled ? (
          <View>
            <Button title={t('detail.findNew')} onPress={() => router.push({ pathname: '/request/new', params: { repeatId: r.id } })} testID="detail-find-new" />
            <Button variant="outline" title={t('detail.toHome')} onPress={() => router.dismissTo('/' as never)} style={styles.cancelGap} testID="detail-home" />
          </View>
        ) : undefined
      }
    >
      <Header
        onBack={back}
        title={cancelled ? t('detail.title', { number: formatRequestNumber(r.number) }) : formatRequestNumber(r.number)}
        right={
          // UX-C04: a cancelled order has one status pill, under the hero.
          cancelled ? undefined : <StatusPill label={t(`common:requestStatus.${r.status}`)} tone={requestStatusTone(r.status)} testID="detail-status" />
        }
      />

      {showsSearchLink(r) ? (
        <Card dark onPress={() => router.push(`/request/${r.id}/searching` as never)} style={styles.block} testID="detail-searching">
          <AppText variant="bodyStrong" color="textInverse">
            {t('detail.searchingNow')}
          </AppText>
          <AppText variant="caption" color="textInverseMuted">
            {t('detail.openSearch')}
          </AppText>
        </Card>
      ) : null}
      {cancelled ? (
        // Board B7 (UX-C03 / UX-C04): who cancelled, one "Ləğv edildi" pill, then time, free/late kind and the penalty.
        <View style={styles.block} testID="detail-cancel-summary">
          <View style={styles.cancelHero}>
            <View style={styles.cancelIcon}>
              <Ionicons name="close" size={36} color={colors.danger} />
            </View>
            <AppText variant="h1" align="center" testID="detail-cancel-title">
              {t(cancelledByCustomer(r) ? 'detail.cancelledByYou' : 'detail.cancelledTitle')}
            </AppText>
            <Badge label={t('common:requestStatus.CANCELLED')} tone="danger" style={styles.cancelPill} testID="detail-status" />
          </View>
          <Card>
            <InfoLine label={t('detail.cancelTime')} value={cancelTimeText} testID="detail-cancel-time" />
            <InfoLine
              label={t('detail.cancelKind')}
              value={t(lateCharged ? 'detail.kindLate' : 'detail.kindFree')}
              testID="detail-cancel-kind"
            />
            {r.cancelReason ? <InfoLine label={t('detail.cancelReason')} value={r.cancelReason} testID="detail-cancel-reason" /> : null}
            {penalty !== null ? (
              <>
                <InfoLine label={t('detail.penalty')} value={formatMoney(penalty, locale)} danger testID="detail-cancel-penalty" />
                <View style={styles.cancelNote}>
                  <Banner
                    tone="danger"
                    icon="warning-outline"
                    message={t('detail.penaltyCharged', { amount: formatMoney(penalty, locale) })}
                    testID="detail-cancel-charged"
                  />
                </View>
              </>
            ) : null}
          </Card>
          {r.assignments.length === 0 ? (
            // Cancelled while still searching: no handyman had accepted, so the "5 minutes after acceptance" rule and
            // "the handyman will not come" say nothing true here (QA TZ-021).
            <AppText variant="small" color="textMuted" align="center" style={styles.cancelFoot} testID="detail-cancel-note">
              {t('detail.cancelNoteSearching')}
            </AppText>
          ) : freeCancelMin !== null ? (
            <AppText variant="small" color="textMuted" align="center" style={styles.cancelFoot} testID="detail-cancel-note">
              {t('detail.cancelNote', { min: freeCancelMin })}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {r.timing === 'SCHEDULED' && r.status === 'SEARCHING' ? (
        <Banner tone="info" message={t('detail.scheduledWaiting')} testID="detail-scheduled" />
      ) : null}
      {r.status === 'EXPIRED' ? (
        <View style={styles.block} testID="detail-expired">
          <Banner tone="danger" message={t('searching.expiredMessage')} />
          <Button title={t('searching.repeat')} onPress={() => router.push({ pathname: '/request/new', params: { repeatId: r.id } })} testID="detail-repeat" />
        </View>
      ) : null}

      <Card style={styles.block}>
        <View style={styles.row}>
          <CategoryIcon icon={r.category.icon} size={18} />
          <View style={styles.rowText}>
            <AppText variant="bodyStrong">{r.category.name}</AppText>
            <AppText variant="caption" color="textMuted" testID="detail-timing">
              {t(`common:timing.${r.timing}`)} · {formatDateTime(r.timing === 'SCHEDULED' && r.scheduledAt ? r.scheduledAt : r.createdAt)}
            </AppText>
          </View>
        </View>
        <Section label={t('common:fields.address')}>
          <AppText variant="body">{r.address.formatted}</AppText>
          {details ? (
            <AppText variant="caption" color="textMuted">
              {details}
            </AppText>
          ) : null}
        </Section>
        <Section label={t('common:fields.description')}>
          <AppText variant="body" testID="detail-description">
            {r.description}
          </AppText>
        </Section>
        {r.photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photos}>
            {r.photos.map((p) => (
              <Image key={p.id} source={{ uri: p.url }} style={styles.photo} testID={`detail-photo-${p.id}`} />
            ))}
          </ScrollView>
        ) : null}
        {r.providerPreference !== 'ANY' ? (
          <Section label={t('request.preference')}>
            <AppText variant="body">{t(`common:providerPreference.${r.providerPreference}`)}</AppText>
          </Section>
        ) : null}
        {/* A zero emergency fee holds nothing: no "Bloklanıb: 0,00 ₼" section. */}
        {r.emergencyFee && r.emergencyFee.total > 0 ? (
          <Section label={t('detail.emergencyFee')}>
            <AppText variant="body" testID="detail-emergency">
              {t('detail.emergencyFeeLine', {
                total: formatMoney(r.emergencyFee.total, locale),
                captured: formatMoney(r.emergencyFee.captured, locale),
              })}
            </AppText>
          </Section>
        ) : null}
      </Card>

      {/* UX-C04: a cancelled order shows no handyman / slot cards with their own status pills. */}
      {cancelled ? null : (
        <>
          <AppText variant="h3" style={styles.sectionTitle}>
            {t('detail.handymen', { filled: r.slotsFilled, total: r.slotsRequested })}
          </AppText>
          {r.slots.map((slot) => {
            const a = slot.assignmentId ? byId.get(slot.assignmentId) : undefined;
            return (
              <Card key={slot.index} style={styles.slot} testID={`detail-slot-${slot.index}`}>
                <View style={styles.row}>
                  <AppText variant="small" color="textMuted" style={styles.rowText}>
                    {t('detail.slot', { n: slot.index + 1 })}
                  </AppText>
                  <StatusPill label={t(`slotStatus.${slot.status}`)} tone={slotStatusTone(slot.status)} />
                </View>
                {a ? <AssignmentSummary a={a} /> : null}
              </Card>
            );
          })}
          {r.assignments
            .filter((a) => !r.slots.some((s) => s.assignmentId === a.id))
            .map((a) => (
              <Card key={a.id} style={styles.slot} testID={`detail-past-${a.id}`}>
                <AssignmentSummary a={a} />
              </Card>
            ))}
        </>
      )}

      {r.cancelledAt && !cancelled ? (
        <AppText variant="small" color="textMuted" style={styles.sectionTitle} testID="detail-cancelled-at">
          {t('detail.cancelledAt', { time: formatDateTime(r.cancelledAt) })}
          {r.cancelReason ? ` · ${r.cancelReason}` : ''}
        </AppText>
      ) : null}

      {r.canCancel ? (
        <Button variant="outline" title={t('detail.cancel')} onPress={() => setConfirm(true)} style={styles.cancel} testID="detail-cancel" />
      ) : null}

      <BottomSheet visible={confirm} onClose={() => setConfirm(false)} title={t('searching.cancelTitle')} testID="detail-cancel-sheet">
        <CancelPreview r={r} />
        <Button variant="danger" title={t('searching.cancelConfirm')} onPress={() => void cancel()} loading={cancelling} testID="detail-cancel-confirm" />
        <View style={styles.gap} />
        <Button variant="outline" title={t('common:actions.close')} onPress={() => setConfirm(false)} testID="detail-cancel-keep" />
      </BottomSheet>
    </Screen>
  );
}

function CancelPreview({ r }: { r: RequestDetail }) {
  const { t, locale } = useT();
  return (
    <AppText variant="body" style={styles.preview} testID="detail-cancel-preview">
      {r.cancelPenaltyPreview > 0
        ? t('searching.cancelPenalty', { amount: formatMoney(r.cancelPenaltyPreview, locale) })
        : t(cancelFreeKey(r))}
    </AppText>
  );
}

function InfoLine({ label, value, danger, testID }: { label: string; value: string; danger?: boolean; testID?: string }) {
  return (
    <View style={styles.infoLine} testID={testID}>
      <AppText variant="body" color="textMuted">
        {label}
      </AppText>
      <AppText variant="bodyStrong" color={danger ? 'danger' : 'text'} style={styles.infoValue}>
        {value}
      </AppText>
    </View>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      {children}
    </View>
  );
}

/** Provider card inside a slot: photo, name, rating, completed jobs, company, status (no phone before contact unlock). */
function AssignmentSummary({ a }: { a: CustomerAssignment }) {
  const { t } = useT();
  const p = a.provider;
  return (
    <Pressable
      style={[styles.row, styles.assignment]}
      onPress={() => router.push(`/assignment/${a.id}` as never)}
      accessibilityRole="button"
      accessibilityHint={t('detail.track')}
      testID={`detail-assignment-${a.id}`}
    >
      <Avatar uri={p.photo?.url} firstName={p.firstName} lastName={p.lastName} size={44} />
      <View style={styles.rowText}>
        <AppText variant="bodyStrong">{`${p.firstName} ${p.lastName}`.trim()}</AppText>
        <View style={styles.row}>
          {p.ratingAvg !== null ? <Stars value={p.ratingAvg} size={12} showValue /> : null}
          <AppText variant="caption" color="textMuted" style={styles.jobs}>
            {t('detail.jobs', { count: p.completedCount })}
          </AppText>
        </View>
        {p.company ? (
          <AppText variant="caption" color="textMuted">
            {p.company.name}
          </AppText>
        ) : null}
      </View>
      <StatusPill label={t(`common:assignmentStatus.${a.status}`)} tone={assignmentStatusTone(a.status)} />
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} style={styles.chevron} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1, marginHorizontal: spacing.sm },
  section: { marginTop: spacing.md },
  photos: { marginTop: spacing.md },
  photo: { width: 72, height: 72, borderRadius: 10, marginRight: spacing.sm, backgroundColor: colors.border },
  sectionTitle: { marginTop: spacing.sm, marginBottom: spacing.sm },
  slot: { marginBottom: spacing.sm },
  assignment: { marginTop: spacing.sm },
  jobs: { marginLeft: spacing.xs },
  chevron: { marginLeft: spacing.xs },
  cancel: { marginTop: spacing.lg },
  gap: { height: spacing.sm },
  preview: { marginBottom: spacing.md },
  cancelHero: { alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.lg },
  cancelPill: { alignSelf: 'center', marginTop: spacing.md },
  cancelFoot: { marginTop: spacing.md, marginHorizontal: spacing.sm },
  cancelIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  infoLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: spacing.xs },
  infoValue: { flexShrink: 1, textAlign: 'right', marginLeft: spacing.md },
  cancelNote: { marginTop: spacing.sm, marginBottom: -spacing.md },
  cancelGap: { marginTop: spacing.sm },
});
