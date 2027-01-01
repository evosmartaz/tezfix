import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { DEFAULT_SETTINGS, api, formatDate, formatMoney, formatPhone, type CustomerAssignment } from '@tezfiks/shared';
import {
  AppText,
  Banner,
  Button,
  Card,
  Countdown,
  ErrorState,
  Header,
  LoadingState,
  MAP_SHEET_OVERLAP,
  MapFab,
  MapPill,
  MapSheet,
  MapTopBar,
  Screen,
  StatusPill,
  Timeline,
  colors,
  radii,
  spacing,
  useApi,
  useClockOffset,
  useT,
  useToast,
} from '@tezfiks/mobile';
import { ConfirmSheet } from '../../../components/ConfirmSheet';
import { ProviderCard } from '../../../components/ProviderCard';
import { TrackingMap } from '../../../components/TrackingMap';
import { qk, useAssignment, usePublicConfig, useRequest } from '../../../data/queries';
import { useAssignmentLive, useKeyRegistry } from '../../../hooks/useAssignmentLive';
import { assignmentStatusTone } from '../../../lib/orders';
import { requestErrorInfo } from '../../../lib/requestErrors';
import {
  contactHasNoPhone,
  contactState,
  declineSplit,
  etaLabelMinutes,
  freeCancelSecondsLeft,
  isActiveAssignment,
  penaltyCompensationOf,
  siblingAssignments,
  telUrl,
  trackingPhase,
  trackingSteps,
} from '../../../lib/tracking';

/** Safety net while a job runs (socket events are hints; REST is the truth). */
const ACTIVE_POLL_MS = 20_000;

type Sheet = 'cancel' | 'noShow' | 'decline' | null;

/** Height the floating top bar takes over the map (its 48 dp buttons plus margins), and the countdown banner under it. */
const MAP_TOP_BAR = spacing.sm + 48 + spacing.md;
const FREE_BANNER = 64;

/**
 * Board 02 B5 tracking. While the handyman is on the way or at the door the map fills the screen (route, his live
 * position, the address) with a back button, the status and the free-cancel countdown floating over it, and a sheet
 * whose header is the ETA "12 dəq məsafədə"; the sheet holds the provider card, Zəng et / Mesaj yaz (locked until the
 * contact unlock), the timeline and cancel / no-show / decline on arrival. Later phases (price C1, tip, rating,
 * guarantee) and ended jobs use the plain scrolling page.
 */
export default function AssignmentTrackingRoute() {
  const { t, locale } = useT();
  const client = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const keys = useKeyRegistry();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [polling, setPolling] = useState<number | false>(ACTIVE_POLL_MS);
  const q = useAssignment(id, { pollMs: polling });
  const a = q.data;
  const req = useRequest(a?.requestId);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const prevStatus = useRef<string | null>(null);
  /** The price arrived while another screen (e.g. the chat) was on top: open the payment once tracking is visible again. */
  const payDue = useRef(false);
  const focused = useIsFocused();
  const clockOffset = useClockOffset();
  const config = usePublicConfig();
  const insets = useSafeAreaInsets();

  useAssignmentLive(id, () => {
    void q.refetch();
    if (a) void queryClient.invalidateQueries({ queryKey: qk.request(a.requestId) });
  });

  useEffect(() => {
    if (!a) return;
    setPolling(isActiveAssignment(a.status) ? ACTIVE_POLL_MS : false);
    // The handyman proposed the price while the customer watches: open the payment screen (board 02 C1).
    if (prevStatus.current && prevStatus.current !== 'PRICE_PROPOSED' && a.status === 'PRICE_PROPOSED') payDue.current = true;
    if (a.status !== 'PRICE_PROPOSED') payDue.current = false;
    prevStatus.current = a.status;
    if (payDue.current && focused) {
      payDue.current = false;
      router.push(`/assignment/${a.id}/pay` as never);
    }
  }, [a?.status, a?.id, focused]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/orders'));

  if (q.isPending) return <LoadingState testID="tracking-loading" />;
  if (q.isError || !a) {
    return (
      <Screen testID="tracking-screen">
        <Header onBack={back} />
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }

  const phase = trackingPhase(a.status);
  const contact = contactState(a);
  const noPhone = contactHasNoPhone(a);
  // Live ETA from acceptance: the server tracks the handyman before "Yola çıxdım" too (founder decision 2026-10-26).
  const eta = phase === 'accepted' || phase === 'enRoute' ? etaLabelMinutes(a.etaSec) : null;
  const siblings = siblingAssignments(req.data?.assignments ?? [], a.id);
  const target = req.data ? { lat: req.data.address.lat, lng: req.data.address.lng } : null;
  const showMap = phase === 'accepted' || phase === 'enRoute' || phase === 'arrived';

  const after = (updated: CustomerAssignment, message: string) => {
    queryClient.setQueryData(qk.assignment(updated.id), updated);
    void queryClient.invalidateQueries({ queryKey: qk.request(updated.requestId) });
    void queryClient.invalidateQueries({ queryKey: qk.requestsRoot });
    void queryClient.invalidateQueries({ queryKey: qk.account });
    void queryClient.invalidateQueries({ queryKey: qk.wallet });
    setSheet(null);
    toast.show(message, { kind: 'success' });
  };

  const act = async (kind: Exclude<Sheet, null>, reason: string) => {
    setBusy(true);
    try {
      const body = reason ? { reason } : {};
      let updated: CustomerAssignment;
      if (kind === 'cancel') {
        updated = await client.call(api.assignments.cancel, { params: { id: a.id }, body, idempotencyKey: keys.get('cancel') });
      } else if (kind === 'decline') {
        updated = await client.call(api.assignments.declineOnArrival, { params: { id: a.id }, body, idempotencyKey: keys.get('decline') });
      } else {
        updated = await client.call(api.assignments.reportNoShow, { params: { id: a.id }, idempotencyKey: keys.get('noShow') });
      }
      keys.settle(kind);
      after(updated, t(kind === 'cancel' ? 'tracking.cancelled' : kind === 'decline' ? 'tracking.declined' : 'tracking.noShowReported'));
    } catch (err) {
      keys.settle(kind, err);
      toast.show(t(requestErrorInfo(err).messageKey), { kind: 'error' });
      void q.refetch();
    } finally {
      setBusy(false);
    }
  };

  const call = () => {
    if (contact.canCall && a.providerPhone) void Linking.openURL(telUrl(a.providerPhone)).catch(() => undefined);
  };

  const freeLeft = freeCancelSecondsLeft(a, clockOffset);
  const decline = declineSplit(a.actions.declinePenalty, penaltyCompensationOf(config.data));

  const statusPill = (style?: StyleProp<ViewStyle>) => (
    <StatusPill label={t(`common:assignmentStatus.${a.status}`)} tone={assignmentStatusTone(a.status)} style={style} testID="tracking-status" />
  );

  // UX-C05: the free-cancel countdown is pinned at the top, before anything else (floating over the map while it shows).
  // Board B5: black pill, clock + "Pulsuz ləğv: 4:32 qalıb" and the small "Sonra ləğv etsəniz 15 ₼ tutulur" under it.
  // With a zero cancel penalty (admin setting) nothing is charged after the window either, so there is no countdown.
  const cancelPenalty = config.data?.cancelPenalty ?? DEFAULT_SETTINGS.cancelPenalty;
  const freeCancel =
    a.actions.cancel && freeLeft > 0 && cancelPenalty > 0 ? (
      <View style={[styles.freeBanner, showMap ? styles.freeFloating : null]} testID="tracking-free-cancel">
        <Ionicons name="time-outline" size={22} color={colors.textInverse} />
        <View style={styles.freeText}>
          <Countdown
            deadline={a.freeCancelUntil}
            variant="bodyStrong"
            color="textInverse"
            render={(_, time) => t('tracking.freeCancelLeft', { time })}
            testID="tracking-free-countdown"
            onExpire={() => void q.refetch()}
          />
          <AppText variant="caption" color="textInverse" style={styles.freeAfter} testID="tracking-free-after">
            {t('tracking.freeCancelAfter', { amount: formatMoney(cancelPenalty, locale, { compact: true }) })}
          </AppText>
        </View>
      </View>
    ) : null;

  const siblingsBlock = siblings.length ? (
    <View style={styles.block} testID="tracking-siblings">
      <AppText variant="caption" color="textMuted">
        {t('tracking.otherHandymen')}
      </AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {siblings.map((s) => (
          <Pressable key={s.id} style={styles.chip} onPress={() => router.replace(`/assignment/${s.id}` as never)} testID={`tracking-sibling-${s.id}`}>
            <AppText variant="small">{`${s.provider.firstName} ${s.provider.lastName}`.trim()}</AppText>
            <AppText variant="caption" color="textMuted">
              {t(`common:assignmentStatus.${s.status}`)}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  ) : null;

  const providerCard = <ProviderCard provider={a.provider} testID="tracking-provider" />;

  // Board B5 buttons row: grey "Zəng · 5 dəq qalanda" (disabled until the contact unlock) and black "Mesaj yaz".
  const unlockMin = Math.round((config.data?.contactUnlockEtaSec ?? DEFAULT_SETTINGS.contactUnlockEtaSec) / 60);
  const contactBlock = (
    <>
      <View style={styles.contactRow}>
        <Button
          variant="secondary"
          title={contact.canCall ? t('common:actions.call') : noPhone ? t('tracking.callNoPhone') : t('tracking.callWhenNear', { min: unlockMin })}
          onPress={call}
          disabled={!contact.canCall}
          icon={
            <Ionicons
              name={contact.canCall || noPhone ? 'call-outline' : 'lock-closed-outline'}
              size={16}
              color={contact.canCall ? colors.primary : colors.textMuted}
            />
          }
          style={styles.flex}
          testID="tracking-call"
        />
        <View style={styles.hgap} />
        <Button
          title={t('common:actions.message')}
          onPress={() => router.push(`/assignment/${a.id}/chat` as never)}
          disabled={contact.locked}
          icon={<Ionicons name="chatbubble-ellipses-outline" size={16} color={contact.locked ? colors.textMuted : colors.textInverse} />}
          style={styles.flex}
          testID="tracking-chat"
        />
      </View>
      {contact.canCall && a.providerPhone ? (
        <AppText variant="bodyStrong" style={styles.line} testID="tracking-phone">
          {t('tracking.phone', { phone: formatPhone(a.providerPhone, 'international') })}
        </AppText>
      ) : null}
      {contact.locked && isActiveAssignment(a.status) ? (
        <AppText variant="caption" color="textMuted" style={styles.line} testID="tracking-locked-hint">
          {t('tracking.lockedHint')}
        </AppText>
      ) : null}
      {noPhone && isActiveAssignment(a.status) ? (
        <AppText variant="caption" color="textMuted" style={styles.line} testID="tracking-no-phone-hint">
          {t('tracking.noPhoneHint')}
        </AppText>
      ) : null}
    </>
  );
  const providerBlock = (
    <>
      {providerCard}
      {/* A cancelled job has nobody to call or write to: no dead "Zəng · 5 dəq qalanda" / "Mesaj yaz" (QA TZ-028). */}
      {phase === 'cancelled' ? null : contactBlock}
    </>
  );

  const timeline = (
    <Timeline
      steps={trackingSteps(a).map((s) => ({ key: s.key, label: t(`tracking.steps.${s.key}`), time: s.time, state: s.state }))}
      testID="tracking-timeline"
    />
  );

  const actionButtons = (
    <>
      {a.actions.reportNoShow ? (
        <Button variant="outline" title={t('tracking.noShow')} onPress={() => setSheet('noShow')} style={styles.line} testID="tracking-noshow" />
      ) : null}
      {a.actions.declineOnArrival ? (
        <Button variant="outline" title={t('tracking.decline')} onPress={() => setSheet('decline')} style={styles.line} testID="tracking-decline" />
      ) : null}
      {a.actions.cancel ? (
        <Button
          variant="dangerOutline"
          // A one-handyman order ends with its handyman ("Sifarişi ləğv et", board B5); with several, only this one is cancelled.
          title={t((req.data?.slotsRequested ?? 1) > 1 ? 'tracking.cancel' : 'detail.cancel')}
          onPress={() => setSheet('cancel')}
          style={styles.line}
          testID="tracking-cancel"
        />
      ) : null}
      <Button variant="ghost" title={t('tracking.viewRequest')} onPress={() => router.push(`/request/${a.requestId}` as never)} testID="tracking-request" />
    </>
  );

  const sheets = (
    <>
      <ConfirmSheet
        visible={sheet === 'cancel'}
        title={t('tracking.cancelTitle')}
        message={a.actions.cancelPenalty > 0 ? t('tracking.cancelPenalty', { amount: formatMoney(a.actions.cancelPenalty, locale) }) : t('tracking.cancelFree')}
        confirmLabel={t('tracking.cancelConfirm')}
        cancelLabel={t('tracking.goBack')}
        withReason
        loading={busy}
        onConfirm={(reason) => void act('cancel', reason)}
        onClose={() => setSheet(null)}
        testID="tracking-cancel-sheet"
      />
      <ConfirmSheet
        visible={sheet === 'decline'}
        title={t('tracking.declineTitle')}
        // A zero decline penalty (admin setting) charges nothing: a plain confirmation, no amounts and no debt sentence.
        message={
          decline.amount > 0
            ? t('tracking.declineWarning', {
                amount: formatMoney(decline.amount, locale),
                comp: formatMoney(decline.comp, locale),
                fee: formatMoney(decline.fee, locale),
              })
            : t('tracking.declineWarningFree')
        }
        confirmLabel={t('tracking.declineConfirm')}
        cancelLabel={t('tracking.goBack')}
        withReason
        loading={busy}
        onConfirm={(reason) => void act('decline', reason)}
        onClose={() => setSheet(null)}
        testID="tracking-decline-sheet"
      />
      <ConfirmSheet
        visible={sheet === 'noShow'}
        title={t('tracking.noShowTitle')}
        message={t('tracking.noShowText')}
        confirmLabel={t('tracking.noShowConfirm')}
        cancelLabel={t('tracking.goBack')}
        loading={busy}
        onConfirm={() => void act('noShow', '')}
        onClose={() => setSheet(null)}
        testID="tracking-noshow-sheet"
      />
    </>
  );

  if (showMap) {
    // Keep the route and both pins clear of the floating top bar (and the countdown under it) and of the sheet's edge.
    const mapPadding = {
      top: insets.top + MAP_TOP_BAR + (freeCancel ? FREE_BANNER : 0),
      bottom: MAP_SHEET_OVERLAP + spacing.lg,
      left: spacing.xl,
      right: spacing.xl,
    };
    return (
      <Screen padded={false} edges={['bottom']} style={styles.mapRoot} testID="tracking-screen">
        <View style={styles.mapArea}>
          <TrackingMap assignment={a} target={target} bottomInset={MAP_SHEET_OVERLAP} padding={mapPadding} etaMinutes={eta} />
          <MapTopBar
            left={<MapFab icon="arrow-back" onPress={back} accessibilityLabel={t('common:actions.back')} testID="tracking-back" />}
            right={
              <MapPill tone="light" style={styles.statusWrap}>
                {statusPill(styles.statusOnMap)}
              </MapPill>
            }
          >
            {freeCancel}
          </MapTopBar>
        </View>
        <MapSheet
          testID="tracking-sheet"
          header={
            <View>
              <AppText variant="caption" color="textMuted" accessibilityRole="header">
                {t('tracking.title')}
              </AppText>
              {eta !== null ? (
                <View testID="tracking-eta">
                  <AppText variant="h1">{t('tracking.etaAway', { minutes: eta })}</AppText>
                </View>
              ) : null}
              <View testID="tracking-phase" style={styles.phaseLine}>
                <AppText variant={eta !== null ? 'small' : 'h2'} color={eta !== null ? 'textMuted' : 'text'}>
                  {t(`tracking.phase.${phase}`)}
                </AppText>
              </View>
            </View>
          }
        >
          {/* Board B5 sheet order: handyman, timeline, Zəng / Mesaj row, cancel. */}
          <View style={styles.sheetSection}>{providerCard}</View>
          {siblingsBlock}
          <View style={styles.sheetSection}>{timeline}</View>
          {contactBlock}
          {actionButtons}
        </MapSheet>
        {sheets}
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom']} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} testID="tracking-screen">
      <Header onBack={back} title={t('tracking.title')} right={statusPill()} />

      {freeCancel}
      {siblingsBlock}

      <Banner tone={phase === 'cancelled' ? 'neutral' : phase === 'disputed' ? 'warning' : 'success'} message={t(`tracking.phase.${phase}`)} testID="tracking-phase" />

      <Card style={styles.block}>{providerBlock}</Card>

      {phase === 'price' ? (
        <Card style={styles.block} testID="tracking-price">
          <AppText variant="caption" color="textMuted">
            {t('pay.agreed')}
          </AppText>
          <AppText variant="h2">{a.price ? formatMoney(a.price.total, locale) : '—'}</AppText>
          <Button title={t('tracking.pay')} onPress={() => router.push(`/assignment/${a.id}/pay` as never)} style={styles.line} testID="tracking-pay" />
        </Card>
      ) : null}

      {phase === 'completed' ? (
        <Card style={styles.block} testID="tracking-completed">
          {a.price ? (
            <AppText variant="bodyStrong" testID="tracking-total">
              {t('tracking.total', { amount: formatMoney(a.price.total, locale) })}
            </AppText>
          ) : null}
          {a.paymentMethod ? (
            <AppText variant="small" color="textMuted">
              {t(a.paymentMethod === 'CARD' ? 'tracking.paidCard' : 'tracking.paidCash')}
            </AppText>
          ) : null}
          {a.tipAmount ? (
            <AppText variant="small" color="textMuted" testID="tracking-tipped">
              {t('tracking.tipped', { amount: formatMoney(a.tipAmount, locale) })}
            </AppText>
          ) : null}
          {a.guaranteeUntil ? (
            <AppText variant="small" color="primaryDark" testID="tracking-guarantee-until">
              {t('tracking.guaranteeUntil', { date: formatDate(a.guaranteeUntil) })}
            </AppText>
          ) : null}
          {a.actions.tip ? (
            <Button variant="accent" title={t('tracking.tip')} onPress={() => router.push(`/assignment/${a.id}/tip` as never)} style={styles.line} testID="tracking-tip" />
          ) : null}
          {a.actions.rate ? (
            <Button title={t('tracking.rate')} onPress={() => router.push(`/assignment/${a.id}/rate` as never)} style={styles.line} testID="tracking-rate" />
          ) : null}
          {a.actions.guaranteeClaim ? (
            <Button
              variant="outline"
              title={t('tracking.guarantee')}
              onPress={() => router.push(`/assignment/${a.id}/guarantee` as never)}
              style={styles.line}
              testID="tracking-guarantee"
            />
          ) : null}
        </Card>
      ) : null}

      <Card style={styles.block}>{timeline}</Card>

      {actionButtons}
      {sheets}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { marginBottom: spacing.md },
  line: { marginTop: spacing.sm },
  hgap: { width: spacing.sm },
  contactRow: { flexDirection: 'row', marginTop: spacing.md },
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mapRoot: { backgroundColor: colors.surface },
  mapArea: { flex: 1, minHeight: 200 },
  statusWrap: { paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
  /** On the map the pill sits in a content-sized wrapper, where its default 50 % cap would collapse it to "…". */
  statusOnMap: { maxWidth: 220 },
  phaseLine: { marginTop: spacing.xxs },
  /** Sections of the tracking sheet, split by hairlines instead of cards (the sheet is already a white card). */
  sheetSection: { paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  freeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.dark,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginBottom: spacing.md,
  },
  freeFloating: {
    marginBottom: 0,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  freeText: { flex: 1, marginLeft: spacing.sm },
  freeAfter: { opacity: 0.8, marginTop: spacing.xxs },
});
