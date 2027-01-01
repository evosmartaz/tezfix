import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, formatDateTime, formatMoney, shortName, type OfferCandidateWorker, type OfferView } from '@tezfiks/shared';
import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  ListItem,
  LoadingState,
  colors,
  errorMessage,
  radii,
  serverNow,
  spacing,
  useApi,
  useAuth,
  useCountdown,
  useT,
} from '@tezfiks/mobile';
import { VerificationCard } from './VerificationCard';
import { qk, usePublicConfig } from '../hooks/queries';
import { DECLINE_UNDO_MS, useCompanyOffers } from '../hooks/useCompanyOffers';
import {
  defaultSelection,
  isSelectableWorker,
  kmLabel,
  lastSeenAgo,
  reconcileSelection,
  sortCandidates,
  toggleWorker,
} from '../lib/company';
import { setOfferCardVisible } from '../online/alert';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** "0:24" in the grey countdown pill. */
function pillTime(left: number): string {
  const s = Math.max(0, Math.floor(left));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Manager mode home (board P0): white header with the company name, "İdarəedici · <name>" and the black balance badge;
 * "Bu gün" (Sifariş / Gəlir / Haqq), the team row, incoming orders with the worker picker (P1) and the menu.
 */
export function CompanyHome({ companyId }: { companyId: string }) {
  const { t, locale } = useT();
  const client = useApi();
  const me = useAuth((s) => s.me);
  const company = useQuery({ queryKey: qk.company(companyId), queryFn: () => client.call(api.company.get, { params: { companyId } }) });
  const approved = company.data?.status === 'APPROVED';
  const config = usePublicConfig();
  const dashboard = useQuery({
    queryKey: qk.companyDashboard(companyId),
    enabled: approved,
    refetchInterval: 60_000,
    queryFn: () => client.call(api.company.dashboard, { params: { companyId } }),
  });
  if (company.isLoading) {
    return (
      <View style={styles.body}>
        <LoadingState />
      </View>
    );
  }
  if (company.isError) {
    return (
      <View style={styles.body}>
        <ErrorState error={company.error} message={errorMessage(t, company.error)} onRetry={() => void company.refetch()} />
      </View>
    );
  }
  const c = company.data!;
  const balance = formatMoney(dashboard.data?.wallet.available ?? c.wallet.available, locale, { compact: true });
  const managerName = [me?.firstName, me?.lastName].filter(Boolean).join(' ');
  return (
    <View testID="home-company-mode">
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="h1" numberOfLines={2} testID="company-name">
            {c.name}
          </AppText>
          {managerName ? (
            <AppText variant="small" color="textMuted" testID="company-manager">
              {t('mode.managerLine', { name: managerName })}
            </AppText>
          ) : null}
        </View>
        {/* UX-P09: the black balance badge is a >= 48 dp button; screen readers hear "Balans: 290 ₼". */}
        <Pressable
          style={styles.balanceHit}
          onPress={() => router.push('/balance' as never)}
          accessibilityRole="button"
          accessibilityLabel={t('mode.balanceChip', { amount: balance })}
          testID="company-balance"
        >
          <View style={styles.balanceChip}>
            <Ionicons name="wallet-outline" size={18} color={colors.textInverse} />
            <AppText variant="bodyStrong" color="textInverse" style={styles.balanceText} testID="company-balance-amount">
              {balance}
            </AppText>
          </View>
        </Pressable>
      </View>
      <View style={styles.body}>
        {!approved ? (
          <VerificationCard
            status={c.status}
            rejectReason={c.rejectReason ?? c.kyc.rejectReason}
            blockedReason={c.kyc.blockedReason}
            attemptsLeft24h={c.kyc.attemptsLeft24h}
            subject="COMPANY"
            onStartKyc={() => router.push({ pathname: '/kyc', params: { subject: 'COMPANY', companyId } } as never)}
            submittedAt={c.kyc.submittedAt}
            onRefresh={c.status === 'PENDING_REVIEW' ? () => void company.refetch() : undefined}
            refreshing={company.isRefetching}
            support
          />
        ) : (
          <View>
            <Card testID="company-stats">
              <AppText variant="h3">{t('home.today')}</AppText>
              {dashboard.data ? (
                <View style={styles.stats}>
                  <Stat value={String(dashboard.data.jobsToday)} label={t('company.stats.jobsToday')} testID="company-stat-jobs" />
                  <Stat value={formatMoney(dashboard.data.revenueToday, locale, { compact: true })} label={t('company.stats.revenueToday')} testID="company-stat-revenue" />
                  {/* With a zero platform fee (admin setting) there is nothing to count: no "0 ₼" fees tile. */}
                  {config.data?.requestFee === 0 && dashboard.data.feesToday === 0 ? null : (
                    <Stat value={formatMoney(Math.abs(dashboard.data.feesToday), locale, { compact: true })} label={t('company.stats.feesToday')} testID="company-stat-fees" />
                  )}
                </View>
              ) : null}
            </Card>
            {/* UX-W04: one team count, the same wording everywhere. */}
            <View style={styles.teamRow}>
              <Ionicons name="people-outline" size={18} color={colors.text} />
              <AppText variant="small" style={styles.teamText} testID="company-team">
                {t('mode.companyStats', { online: dashboard.data?.onlineWorkers ?? c.onlineWorkers, total: dashboard.data?.membersCount ?? c.membersCount })}
              </AppText>
            </View>
            <IncomingOrders companyId={companyId} />
          </View>
        )}
        <Card padded={false} style={styles.block}>
          <MenuItem icon="list-outline" title={t('company.menu.jobs')} onPress={() => router.push('/orders' as never)} testID="company-menu-jobs" />
          <MenuItem icon="people-outline" title={t('company.menu.members')} onPress={() => router.push(`/company/${companyId}/members` as never)} testID="company-menu-members" />
          <MenuItem icon="wallet-outline" title={t('company.menu.balance')} onPress={() => router.push('/balance' as never)} testID="company-menu-balance" />
          <MenuItem icon="briefcase-outline" title={t('company.menu.projects')} onPress={() => router.push(`/projects?companyId=${companyId}` as never)} testID="company-menu-projects" />
          <MenuItem icon="settings-outline" title={t('company.menu.settings')} onPress={() => router.push(`/company/${companyId}/settings` as never)} testID="company-menu-settings" last />
        </Card>
      </View>
    </View>
  );
}

/** Menu row with 16 dp inner padding inside the card (UX-P12). */
function MenuItem({ icon, title, onPress, testID, last }: { icon: IconName; title: string; onPress: () => void; testID: string; last?: boolean }) {
  return (
    <View style={styles.menuRow}>
      <ListItem title={title} left={<Ionicons name={icon} size={22} color={colors.primary} />} chevron divider={!last} onPress={onPress} testID={testID} />
    </View>
  );
}

function Stat({ value, label, testID }: { value: string; label: string; testID?: string }) {
  return (
    <View style={styles.stat} testID={testID}>
      <AppText variant="h2" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

function IncomingOrders({ companyId }: { companyId: string }) {
  const { t } = useT();
  const q = useCompanyOffers(companyId, true);
  // UX-P19: while offer cards are on screen the server's OFFER_NEW push gets no heads-up banner.
  const showing = q.offers.length > 0;
  useEffect(() => {
    setOfferCardVisible('company', showing);
  }, [showing]);
  useEffect(() => () => setOfferCardVisible('company', false), []);
  return (
    <View style={styles.block} testID="company-incoming">
      <AppText variant="h3">{t('company.incoming')}</AppText>
      {!q.offers.length && !q.declining.length ? (
        <AppText variant="small" color="textMuted" style={styles.line} testID="company-no-offers">
          {t('company.noOffers')}
        </AppText>
      ) : null}
      {/* UX-W07: a declined order can be brought back for 5 s before the decline is sent. */}
      {q.declining.map((o) => (
        <View key={o.id} style={styles.undoRow} testID={`company-offer-declined-${o.id}`}>
          <AppText variant="small" color="textInverse" style={styles.flex}>
            {t('company.declined', { number: o.requestNumber })}
          </AppText>
          <Button
            variant="secondary"
            size="sm"
            title={t('company.undo')}
            onPress={() => q.undoDecline(o.id)}
            fullWidth={false}
            testID={`company-offer-undo-${o.id}`}
          />
        </View>
      ))}
      {q.offers.map((o) => (
        <CompanyOfferCard key={o.id} offer={o} busy={q.busyId === o.id} onAccept={(ids) => void q.accept(o, ids)} onDecline={() => void q.decline(o)} />
      ))}
    </View>
  );
}

/**
 * Incoming order (board P1): "Yeni sifariş #2851" with the grey countdown pill (a polite live region, UX-P18); a
 * black-framed card with the service, area, "İndi · Müştəri: Aysel Q. · ★ 4.8" and "Qəbulda şirkət balansından 10 ₼
 * rezerv edilir"; "Ustanı seçin" (Boşdur / Sifarişdədir / Oflayn rows, UX-P03); İmtina et / Qəbul et və göndər side by
 * side (labels wrap to two lines instead of being cut, BUG-006) and the 5 s undo note (UX-W07). No phone and no exact
 * address (spec 4.4).
 */
export function CompanyOfferCard({
  offer,
  busy,
  onAccept,
  onDecline,
}: {
  offer: OfferView;
  busy: boolean;
  onAccept: (workerIds: string[]) => void;
  onDecline: () => void;
}) {
  const { t, locale } = useT();
  const left = useCountdown(offer.expiresAt);
  const max = Math.max(1, offer.slotsOpen);
  const workers = sortCandidates(offer.candidateWorkers);
  const [selected, setSelected] = useState<string[]>(() => defaultSelection(offer.candidateWorkers, max));
  useEffect(() => {
    setSelected((s) => reconcileSelection(s, offer.candidateWorkers, max));
  }, [offer.candidateWorkers, max]);
  const timing =
    offer.timing === 'SCHEDULED' && offer.scheduledAt ? formatDateTime(offer.scheduledAt) : t(`common:timing.${offer.timing}`);
  const rating = offer.customer.ratingAvg !== null ? ` · ★ ${offer.customer.ratingAvg.toFixed(1)}` : '';
  const fee = formatMoney(offer.fee, locale, { compact: true, plain: true });
  return (
    <View style={styles.offer} testID={`company-offer-${offer.id}`}>
      <View style={styles.head}>
        <AppText variant="h2" style={styles.flex}>
          {t('company.offerTitle', { number: offer.requestNumber })}
        </AppText>
        {offer.isEmergency ? <Badge label={t('offer.emergency')} tone="danger" style={styles.emergency} /> : null}
        <View
          style={styles.timerPill}
          accessible
          accessibilityLabel={t('offer.countdown', { count: left })}
          accessibilityLiveRegion="polite"
          testID={`company-offer-countdown-${offer.id}`}
        >
          <AppText variant="bodyStrong">{pillTime(left)}</AppText>
        </View>
      </View>
      <View style={styles.infoCard}>
        <AppText variant="h3">{offer.descriptionShort ? `${offer.category.name} — ${offer.descriptionShort}` : offer.category.name}</AppText>
        <AppText variant="small" color="textMuted" style={styles.lineXs} testID={`company-offer-area-${offer.id}`}>
          {offer.address.area}
        </AppText>
        <AppText variant="small" color="textMuted" style={styles.lineXs} testID={`company-offer-customer-${offer.id}`}>
          {t('company.customerLine', { timing, name: shortName(offer.customer.firstName, offer.customer.lastInitial) })}
          {rating}
        </AppText>
        {offer.slotsRequested > 1 ? (
          <AppText variant="small" color="textMuted" style={styles.lineXs}>
            {t('company.slots', { open: offer.slotsOpen, total: offer.slotsRequested })}
          </AppText>
        ) : null}
        {/* A zero platform fee reserves nothing from the company balance: no note. */}
        {offer.fee > 0 ? (
          <View style={styles.feeBox}>
            <Ionicons name="warning-outline" size={18} color={colors.text} />
            <AppText variant="small" style={styles.feeText} testID={`company-offer-fee-${offer.id}`}>
              {max > 1 ? t('company.feeNotePerWorker', { fee }) : t('company.feeNote', { fee })}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="h3" style={styles.section}>
        {max > 1 ? t('company.pickWorkers', { selected: selected.length, max }) : t('company.pickWorker')}
      </AppText>
      {!workers.length ? (
        <AppText variant="small" color="textMuted" style={styles.line}>
          {t('company.noCandidates')}
        </AppText>
      ) : null}
      {workers.map((w) => (
        <WorkerRow key={w.handymanId} w={w} selected={selected.includes(w.handymanId)} onPress={() => setSelected((s) => toggleWorker(s, w, max))} />
      ))}
      {/* BUG-006: side by side as on the board; a long label ("Qəbul et və göndər") wraps to a second line. */}
      <View style={styles.actions}>
        <Button variant="outline" title={t('company.decline')} onPress={onDecline} disabled={busy} fullWidth={false} style={styles.action} testID={`company-offer-decline-${offer.id}`} />
        <Button
          title={t('company.acceptSend')}
          onPress={() => onAccept(selected)}
          loading={busy}
          disabled={!selected.length}
          fullWidth={false}
          style={styles.action}
          testID={`company-offer-accept-${offer.id}`}
        />
      </View>
      <AppText variant="caption" color="textMuted" align="center" style={styles.line} testID={`company-offer-undo-hint-${offer.id}`}>
        {t('company.undoHint', { seconds: DECLINE_UNDO_MS / 1000 })}
      </AppText>
    </View>
  );
}

function WorkerRow({ w, selected, onPress }: { w: OfferCandidateWorker; selected: boolean; onPress: () => void }) {
  const { t, locale } = useT();
  const ok = isSelectableWorker(w);
  // P1 / U-B1: "Elektrik • ★ 4.7 • 1,8 km" (the trade that matches the order, else the worker's first trade).
  const parts = [
    w.tradeName?.trim() || null,
    w.ratingAvg !== null ? `★ ${w.ratingAvg.toFixed(1)}` : null,
    kmLabel(w.distanceM, locale),
  ].filter(Boolean);
  // UX-P03: an offline worker is labelled "Oflayn" and greyed out.
  const state = w.busy ? t('company.busy') : !w.online ? t('company.members.offline') : !w.hasTrade ? t('company.noTrade') : t('company.free');
  // "son görünmə 2 saat əvvəl" under an offline worker (server clock, so a wrong phone clock does not skew it).
  const seen = !w.online ? lastSeenAgo(w.lastSeenAt, serverNow()) : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!ok}
      style={[styles.worker, selected ? styles.workerOn : null, !ok ? styles.workerOff : null]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled: !ok }}
      testID={`pick-worker-${w.handymanId}`}
    >
      <Avatar uri={w.photo?.url} firstName={w.firstName} lastName={w.lastName} size={40} />
      <View style={styles.workerText}>
        <AppText variant="bodyStrong">{`${w.firstName} ${w.lastName}`}</AppText>
        <AppText variant="caption" color="textMuted">
          {parts.join(' • ')}
        </AppText>
        {seen ? (
          <AppText variant="caption" color="textMuted" testID={`pick-worker-seen-${w.handymanId}`}>
            {seen.unit === 'justNow' ? t('company.lastSeen.justNow') : t(`company.lastSeen.${seen.unit}`, { count: seen.count })}
          </AppText>
        ) : null}
      </View>
      <Badge label={state} tone={ok ? 'success' : 'neutral'} testID={`pick-worker-state-${w.handymanId}`} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  body: { padding: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  block: { marginTop: spacing.md },
  line: { marginTop: spacing.sm },
  lineXs: { marginTop: spacing.xs },
  section: { marginTop: spacing.lg },
  balanceHit: { minHeight: 48, minWidth: 48, justifyContent: 'center', marginLeft: spacing.sm },
  balanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: colors.dark,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  balanceText: { marginLeft: spacing.xs },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  teamText: { flex: 1, marginLeft: spacing.sm },
  menuRow: { paddingHorizontal: spacing.lg },
  undoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.dark,
    gap: spacing.sm,
  },
  stats: { flexDirection: 'row', marginTop: spacing.md, gap: spacing.sm },
  stat: { flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: radii.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, alignItems: 'center' },
  offer: { marginTop: spacing.md },
  emergency: { alignSelf: 'center', marginLeft: spacing.sm },
  timerPill: { backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginLeft: spacing.sm },
  infoCard: { marginTop: spacing.md, backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.primary, padding: spacing.lg },
  feeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.md,
  },
  feeText: { flex: 1, marginLeft: spacing.sm, color: colors.accentText },
  worker: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  workerOn: { borderColor: colors.primary, borderWidth: 2 },
  workerOff: { opacity: 0.5 },
  workerText: { flex: 1, marginLeft: spacing.md },
  actions: { flexDirection: 'row', marginTop: spacing.lg, gap: spacing.sm },
  action: { flex: 1 },
});
