import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, formatMoney, type CustomerAssignment, type RequestDetail } from '@tezfiks/shared';
import {
  AppText,
  Avatar,
  BottomSheet,
  Button,
  Countdown,
  ErrorState,
  IndeterminateBar,
  LoadingState,
  MAP_SHEET_OVERLAP,
  MapSheet,
  RadarPulse,
  Screen,
  colors,
  radii,
  spacing,
  useApi,
  useSocket,
  useSocketConnected,
  useSocketEvent,
  useT,
  useToast,
} from '@tezfiks/mobile';
import { SearchHexMap } from '../../../components/SearchHexMap';
import { qk, usePublicConfig, useRequest } from '../../../data/queries';
import { groupByRing, mergeCells, requestCell } from '../../../lib/hexagons';
import { RING_REACH_KM, cancelFreeKey, isPartlyFilledSearch, liveAssignmentId, reachKmForRing, staysOnSearchScreen } from '../../../lib/orders';
import { requestErrorInfo } from '../../../lib/requestErrors';

/** Poll as a safety net while searching (socket events are hints; REST is the truth). */
const SEARCH_POLL_MS = 10_000;

/**
 * Board 02 B4 "Yaxınlıqdakı ustalar axtarılır...": the map fills the screen with the covered H3 rings and a radar pulse
 * spreading from the request pin; a sheet over it holds the progress line, the reach, the countdown to the end of the
 * search and cancel. A multi-handyman request becomes ASSIGNED with the first acceptance while the open slots are still
 * dispatched (spec 6.1): the screen then keeps the live search, lists the handymen found so far and links to the order.
 * When the handyman of a single-handyman request accepts, it moves straight to their live tracking (B5); otherwise to the
 * request detail once the search is over (all slots filled, search ended) or the request is cancelled.
 */
export default function SearchingRoute() {
  const { t, locale } = useT();
  const client = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const req = useRequest(id, { pollMs: SEARCH_POLL_MS });
  const config = usePublicConfig();
  const [cells, setCells] = useState<string[]>([]);
  const [endsAt, setEndsAt] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const socket = useSocket();
  const connected = useSocketConnected();
  const r = req.data;

  useEffect(() => {
    if (!r?.search) return;
    setCells((prev) => mergeCells(prev, r.search?.cells ?? []));
    setEndsAt(r.search.endsAt);
  }, [r?.search]);

  useSocketEvent('request:search', (p) => {
    if (p.requestId !== id) return;
    setCells((prev) => mergeCells(prev, p.cells));
    setEndsAt(p.endsAt);
  });
  useSocketEvent('request:updated', (p) => {
    if (p.requestId === id) void req.refetch();
  });
  useSocketEvent('assignment:updated', (p) => {
    if (p.requestId === id) void req.refetch();
  });

  // The request room also carries search progress; the user room alone is enough, so a failed join is harmless.
  useEffect(() => {
    if (!socket || !connected || !id) return;
    socket.emit('room:join', { room: 'request', id });
    return () => {
      socket.emit('room:leave', { room: 'request', id });
    };
  }, [socket, connected, id]);

  useEffect(() => {
    if (!r || staysOnSearchScreen(r)) return;
    // Spec customer flow B4 → B5: the handyman accepted a single-handyman request → their live tracking (map, ETA).
    const live = r.slotsRequested === 1 ? liveAssignmentId(r) : null;
    router.replace((live ? `/assignment/${live}` : `/request/${r.id}`) as never);
  }, [r?.status, r?.isSearching, r?.id]);

  const centerCell = useMemo(() => (r ? requestCell(r.address.lat, r.address.lng) : null), [r?.address.lat, r?.address.lng]);
  const rings = useMemo(() => groupByRing(cells, centerCell), [cells, centerCell]);
  const newestRing = rings.length ? rings[rings.length - 1].ring : 0;

  const cancel = async () => {
    if (!r) return;
    setCancelling(true);
    try {
      const updated = await client.call(api.requests.cancel, { params: { id: r.id }, body: {} });
      queryClient.setQueryData(qk.request(r.id), updated);
      void queryClient.invalidateQueries({ queryKey: qk.requestsRoot });
      setConfirm(false);
      router.replace(`/request/${r.id}` as never);
    } catch (err) {
      toast.show(t(requestErrorInfo(err).messageKey), { kind: 'error' });
      void req.refetch();
    } finally {
      setCancelling(false);
    }
  };

  if (req.isPending) return <LoadingState testID="searching-loading" />;
  if (req.isError || !r) {
    return (
      <Screen testID="searching-screen">
        <ErrorState error={req.error} onRetry={() => void req.refetch()} />
      </Screen>
    );
  }

  if (r.status === 'EXPIRED') return <NoMatch request={r} />;

  const partly = isPartlyFilledSearch(r);
  const km = (v: number) => String(v).replace('.', locale === 'en' ? '.' : ',');
  const byId = new Map(r.assignments.map((a) => [a.id, a]));
  const found = r.slots
    .map((s) => (s.status === 'FILLED' && s.assignmentId ? byId.get(s.assignmentId) : undefined))
    .filter((a): a is CustomerAssignment => !!a);

  return (
    <Screen padded={false} edges={['bottom']} style={styles.root} testID="searching-screen">
      <View style={styles.mapArea}>
        <SearchHexMap cells={cells} center={{ lat: r.address.lat, lng: r.address.lng }} centerCell={centerCell} bottomInset={MAP_SHEET_OVERLAP} />
        {/* The camera keeps the request pin in the middle, so the radar spreads from the pin. */}
        <RadarPulse testID="searching-pulse" />
      </View>
      <MapSheet
        testID="searching-sheet"
        header={
          <View>
            <IndeterminateBar testID="searching-progress" />
            <AppText variant="h2" color="text" style={styles.title}>
              {t(partly ? 'searching.partialTitle' : 'searching.title')}
            </AppText>
            <AppText variant="small" color="textMuted" testID="searching-reach">
              {t('searching.reach', { km: km(reachKmForRing(newestRing)) })}
            </AppText>
            <RadiusChips ring={newestRing} format={km} />
          </View>
        }
        footer={
          <>
            {partly ? (
              <Button title={t('searching.viewOrder')} onPress={() => router.dismissTo(`/request/${r.id}` as never)} testID="searching-view-order" />
            ) : null}
            {/* Board B4: "Usta qəbul edənə qədər ləğv pulsuzdur" above the outlined "Axtarışı dayandır". */}
            {!partly && r.canCancel && r.cancelPenaltyPreview === 0 ? (
              <AppText variant="small" color="textMuted" align="center" style={styles.freeNote} testID="searching-free-note">
                {t('searching.freeUntilAccept')}
              </AppText>
            ) : null}
            <Button
              variant="outline"
              title={t(partly ? 'searching.cancel' : 'searching.stop')}
              onPress={() => setConfirm(true)}
              disabled={!r.canCancel}
              testID="searching-cancel"
            />
          </>
        }
      >
        {r.slotsRequested > 1 ? (
          <AppText variant="bodyStrong" color="text" style={styles.line} testID="searching-slots">
            {t('orders.slotsFilled', { filled: r.slotsFilled, total: r.slotsRequested })}
          </AppText>
        ) : null}
        {found.length ? (
          <View style={styles.found} testID="searching-found">
            <AppText variant="caption" color="textMuted">
              {t('searching.found')}
            </AppText>
            {found.map((a) => (
              <FoundProvider key={a.id} a={a} />
            ))}
          </View>
        ) : null}
        {endsAt ? (
          <View style={styles.countdown}>
            <AppText variant="small" color="textMuted">
              {t('searching.endsIn')}
            </AppText>
            <Countdown deadline={endsAt} color="text" variant="bodyStrong" testID="searching-countdown" />
          </View>
        ) : null}
        {/* A zero emergency fee holds nothing: no "0,00 ₼ is held" line. */}
        {r.emergencyFee && r.emergencyFee.total > 0 ? (
          <AppText variant="caption" color="textMuted" style={styles.line} testID="searching-emergency-held">
            {t('searching.emergencyHeld', { amount: formatMoney(r.emergencyFee.total, locale) })}
          </AppText>
        ) : null}
      </MapSheet>
      <BottomSheet visible={confirm} onClose={() => setConfirm(false)} title={t('searching.cancelTitle')} testID="searching-cancel-sheet">
        <AppText variant="body" style={styles.line}>
          {r.cancelPenaltyPreview > 0
            ? t('searching.cancelPenalty', { amount: formatMoney(r.cancelPenaltyPreview, locale) })
            : t(cancelFreeKey(r, config.data?.emergencyFeePerSlot))}
        </AppText>
        <Button variant="danger" title={t('searching.cancelConfirm')} onPress={() => void cancel()} loading={cancelling} testID="searching-cancel-confirm" />
        <View style={styles.gap} />
        <Button variant="outline" title={t('searching.keepSearching')} onPress={() => setConfirm(false)} testID="searching-cancel-keep" />
      </BottomSheet>
    </Screen>
  );
}

/**
 * Board B4 radius chips ("2 km | 5 km | 10 km", the active one filled grey). Dispatch widens the H3 rings by itself
 * (spec 6.1), so the chips only show where the search is now and the next steps; they are not a control.
 */
function RadiusChips({ ring, format }: { ring: number; format: (km: number) => string }) {
  const { t } = useT();
  const last = RING_REACH_KM.length - 1;
  const current = Math.min(Math.max(ring, 0), last);
  const start = Math.max(0, Math.min(current, last - 2));
  const steps = RING_REACH_KM.slice(start, start + 3);
  const label = `${t('searching.radius')}: ${format(reachKmForRing(ring))} km`;
  return (
    <View style={styles.chips} accessible accessibilityLabel={label} testID="searching-radius">
      {steps.map((v, i) => {
        const active = start + i === current;
        return (
          <View key={v} style={[styles.chip, active && styles.chipOn]} testID={active ? 'searching-radius-active' : undefined}>
            <AppText variant="small" color={active ? 'text' : 'textMuted'} style={active ? styles.chipTextOn : undefined}>
              {`${format(v)} km`}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

/** A handyman who already accepted one of the slots (no phone before contact unlock). */
function FoundProvider({ a }: { a: CustomerAssignment }) {
  const { t } = useT();
  const p = a.provider;
  return (
    <Pressable
      style={styles.foundRow}
      onPress={() => router.push(`/assignment/${a.id}` as never)}
      accessibilityRole="button"
      accessibilityHint={t('detail.track')}
      testID={`searching-found-${a.id}`}
    >
      <Avatar uri={p.photo?.url} firstName={p.firstName} lastName={p.lastName} size={36} />
      <View style={styles.foundText}>
        <AppText variant="bodyStrong" color="text">
          {`${p.firstName} ${p.lastName}`.trim()}
        </AppText>
        <View style={styles.foundMeta}>
          <AppText variant="caption" color="textMuted">
            {p.ratingAvg !== null ? `★ ${p.ratingAvg.toFixed(1)} · ` : ''}
            {t('detail.jobs', { count: p.completedCount })}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

/** Search ended without a handyman (request EXPIRED). */
function NoMatch({ request }: { request: RequestDetail }) {
  const { t } = useT();
  return (
    <Screen testID="searching-expired">
      <View style={styles.expired}>
        <AppText variant="h2" color="text" align="center">
          {t('searching.expiredTitle')}
        </AppText>
        <AppText variant="body" color="textMuted" align="center" style={styles.line}>
          {t('searching.expiredMessage')}
        </AppText>
        <Button
          title={t('searching.repeat')}
          onPress={() => router.replace({ pathname: '/request/new', params: { repeatId: request.id } })}
          style={styles.cta}
          testID="searching-repeat"
        />
        <Button variant="ghost" title={t('searching.toOrders')} onPress={() => router.replace('/orders')} testID="searching-to-orders" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.surface },
  mapArea: { flex: 1 },
  title: { marginTop: spacing.md, marginBottom: spacing.xs },
  line: { marginTop: spacing.sm, marginBottom: spacing.sm },
  countdown: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  cta: { marginTop: spacing.xl, alignSelf: 'stretch' },
  gap: { height: spacing.sm },
  found: { alignSelf: 'stretch', marginTop: spacing.sm },
  foundRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, minHeight: 48 },
  foundText: { flex: 1, marginLeft: spacing.sm },
  foundMeta: { flexDirection: 'row', alignItems: 'center' },
  expired: { flex: 1, justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.surfaceMuted, borderColor: colors.surfaceMuted },
  chipTextOn: { fontWeight: '700' },
  freeNote: { marginBottom: spacing.sm },
});
