import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, formatMoney, type ProProfile } from '@tezfiks/shared';
import {
  AppText,
  Banner,
  Button,
  Card,
  ErrorState,
  ListItem,
  LoadingState,
  MapFab,
  MapPill,
  MapPin,
  Screen,
  TfMapView,
  type TfMapRef,
  colors,
  errorMessage,
  radii,
  shadows,
  spacing,
  upperAzSafe,
  useApi,
  useAuth,
  useT,
} from '@tezfiks/mobile';
import { CompanyHome } from '../../components/CompanyHome';
import { JobStatusBadge } from '../../components/JobParts';
import { ModeSwitcher } from '../../components/ModeSwitcher';
import { OfferModal } from '../../components/OfferModal';
import { VerificationCard } from '../../components/VerificationCard';
import { qk, useCashOnly, useJobPages, useProProfile, usePublicConfig } from '../../hooks/queries';
import { useOfferQueue } from '../../hooks/useOfferQueue';
import { useOnlineSession, type OnlineSession } from '../../hooks/useOnlineSession';
import { useProMode } from '../../hooks/useProMode';
import { todayTiles } from '../../lib/home';

/** How far the "Bu gün" sheet reaches over the bottom of the online map (board U-B1). */
const SHEET_OVERLAP = 24;

/**
 * Home (boards U-B0 / U-B1, P0): a white header with the greeting (personal mode) and the mode switch; personal mode
 * adds the trade chips and the online card, then the map while online or the "Bu gün" and "Balans" cards while offline;
 * manager mode shows the company home.
 */
export default function ProHome() {
  const { t } = useT();
  const firstName = useAuth((s) => s.me?.firstName ?? '');
  const profile = useProProfile();
  const mode = useProMode(profile.data);
  // The online session and the offer queue live here, above the personal/company switch: a handyman who manages a
  // company and switches to company mode while online keeps receiving (and seeing) personal offers, and a profile
  // that leaves APPROVED is turned offline by the session itself (plus the app-level useTrackingGuard).
  const pro = profile.data?.profile ?? null;
  const session = useOnlineSession(pro);
  const approved = !!pro && pro.status === 'APPROVED';
  const offers = useOfferQueue(approved && pro.kind === 'SOLO' && session.online);
  // Offers moved aside for a top-up come back on home, or as soon as the balance changes (a top-up landed).
  const { resume } = offers;
  useFocusEffect(useCallback(() => resume(), [resume]));
  const available = pro?.wallet?.available;
  useEffect(() => resume(), [available, resume]);
  const companyMode = !!profile.data && mode.kind === 'company';
  // Cash-only server (no card payments): a top-up cannot work, so the offer error does not offer one. Asked only for
  // an approved profile: this screen also mounts before the sign-in redirect, where nothing needs the config.
  const cashOnly = useCashOnly(approved);

  return (
    <Screen padded={false} scroll edges={['top']} testID="home-screen" onRefresh={() => void profile.refetch()} refreshing={profile.isRefetching}>
      {/* UX-C19: one light theme. The header is white; the company name replaces the greeting in manager mode (P0). */}
      <View style={styles.hero}>
        {companyMode ? null : <AppText variant="h1">{t('home.greeting', { name: firstName })}</AppText>}
        <ModeSwitcher profile={profile.data} mode={mode} />
      </View>
      {profile.isLoading ? (
        <View style={styles.body}>
          <LoadingState />
        </View>
      ) : null}
      {profile.isError ? (
        <View style={styles.body}>
          <ErrorState error={profile.error} message={errorMessage(t, profile.error)} onRetry={() => void profile.refetch()} />
        </View>
      ) : null}
      {profile.data && mode.kind === 'company' ? <CompanyHome key={mode.companyId} companyId={mode.companyId} /> : null}
      {profile.data && mode.kind === 'personal' && pro ? (
        <PersonalHome profile={pro} session={session} onRefresh={() => void profile.refetch()} refreshing={profile.isRefetching} />
      ) : null}
      <OfferModal
        offer={offers.offer}
        waiting={offers.waiting}
        accepting={offers.accepting}
        error={offers.error}
        onAccept={(o) => void offers.accept(o)}
        onDecline={(o) => void offers.decline(o)}
        onTopUp={cashOnly ? undefined : offers.topUp}
      />
    </Screen>
  );
}

function PersonalHome({
  profile,
  session,
  onRefresh,
  refreshing,
}: {
  profile: ProProfile;
  session: OnlineSession;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { t } = useT();
  if (profile.status !== 'APPROVED') {
    const companyless = profile.kind === 'COMPANY_WORKER' && !profile.company;
    return (
      <View style={styles.body} testID="home-unverified">
        {companyless ? (
          <Banner tone="info" message={t('home.removedFromCompany')} testID="home-removed" />
        ) : (
          <VerificationCard
            status={profile.status}
            rejectReason={profile.rejectReason ?? profile.kyc.rejectReason}
            blockedReason={profile.kyc.blockedReason}
            attemptsLeft24h={profile.kyc.attemptsLeft24h}
            onStartKyc={() => router.push('/kyc')}
            submittedAt={profile.kyc.submittedAt}
            onRefresh={profile.status === 'PENDING_REVIEW' ? onRefresh : undefined}
            refreshing={refreshing}
            support
          />
        )}
        <DeviceSetupLink />
      </View>
    );
  }
  return <ApprovedHome profile={profile} session={session} />;
}

function ApprovedHome({ profile, session }: { profile: ProProfile; session: OnlineSession }) {
  const { t } = useT();
  const config = usePublicConfig();
  const solo = profile.kind === 'SOLO';
  const requestFee = config.data?.requestFee ?? 1000;
  const lowBalance = solo && !!profile.wallet && profile.wallet.available < requestFee;

  return (
    <View testID="home-approved">
      <View style={styles.heroBottom}>
        {/* Every trade of the profile, not only the first (UX-P17). */}
        {profile.trades.length ? (
          <View style={styles.chips} testID="home-trades">
            {profile.trades.map((tr) => (
              <View key={tr.id} style={styles.chip}>
                <AppText variant="small" color="textMuted" numberOfLines={1}>
                  {tr.name}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
        <OnlineCard session={session} />
      </View>

      {/* U-B1: the map fills the body while online and "Bu gün" sits on it as a sheet; U-B0 has no map. */}
      {session.online ? <OnlineMap profile={profile} session={session} /> : null}
      {session.online ? (
        <View style={styles.sheet}>
          <TodayStats profile={profile} />
        </View>
      ) : null}

      <View style={styles.body}>
        <ActiveJobCard />
        {session.online ? null : (
          <Card testID="home-today-card">
            <TodayStats profile={profile} />
          </Card>
        )}

        {profile.company ? (
          <AppText variant="small" color="textMuted" style={styles.companyLine} testID="home-company">
            {t('home.workerOf', { company: profile.company.name })}
          </AppText>
        ) : null}
        {session.warnings
          .filter((w) => !(w === 'LOW_BALANCE' && lowBalance))
          .map((w) => (
            <View key={w} style={styles.block}>
              <Banner tone="warning" message={t(`home.warning.${w}`)} testID={`home-warning-${w}`} />
            </View>
          ))}
        {session.online ? (
          <AppText variant="small" color="textMuted" style={styles.companyLine} testID="home-online-hint">
            {solo ? t('home.waitingOffers') : t('home.waitingCompany')}
          </AppText>
        ) : null}

        {solo && profile.wallet ? <BalanceCard posted={profile.wallet.posted} low={lowBalance} requestFee={requestFee} /> : null}

        {solo ? (
          <Card padded={false} style={styles.block}>
            <ListItem
              title={t('scheduled.title')}
              subtitle={t('scheduled.subtitle')}
              left={<Ionicons name="calendar-outline" size={22} color={colors.primary} />}
              chevron
              divider={false}
              onPress={() => router.push('/scheduled')}
              testID="home-scheduled"
            />
          </Card>
        ) : null}
        <DeviceSetupLink />
      </View>
    </View>
  );
}

/** "Siz oflaynsınız / Sifariş almaq üçün onlayn olun" with a 48 dp switch (UX-P09, UX-P17); black frame while online. */
function OnlineCard({ session }: { session: OnlineSession }) {
  const { t } = useT();
  return (
    <View style={[styles.statusCard, session.online ? styles.statusOn : null]} testID="home-status">
      <View style={styles.flex}>
        <AppText variant="h3">{t(session.online ? 'home.statusOnline' : 'home.statusOffline')}</AppText>
        <AppText variant="small" color="textMuted">
          {t(session.online ? 'home.statusOnlineHint' : 'home.statusOfflineHint')}
        </AppText>
      </View>
      <Pressable
        onPress={() => void session.setOnline(!session.online)}
        disabled={session.busy}
        style={styles.switchHit}
        accessibilityRole="switch"
        accessibilityLabel={t(session.online ? 'home.statusOnline' : 'home.statusOffline')}
        accessibilityState={{ checked: session.online, busy: session.busy }}
        testID="online-toggle"
      >
        <View style={[styles.track, session.online ? styles.trackOn : null]}>
          <View style={[styles.knob, session.online ? styles.knobOn : null]} />
        </View>
        <AppText variant="caption" color={session.online ? 'text' : 'textMuted'} style={styles.switchLabel}>
          {session.busy ? '…' : session.online ? t('home.online') : t('home.offline')}
        </AppText>
      </Pressable>
    </View>
  );
}

/** Online map with the pro's own dot, the identity pill ("Elvin M. • Santexnik +2", UX-P17) and recenter. */
function OnlineMap({ profile, session }: { profile: ProProfile; session: OnlineSession }) {
  const { t } = useT();
  const mapRef = useRef<TfMapRef>(null);
  const position = session.position ?? (profile.base ? { lat: profile.base.lat, lng: profile.base.lng } : null);
  const region = position ? { latitude: position.lat, longitude: position.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 } : undefined;
  const extraTrades = Math.max(0, profile.trades.length - 1);
  const firstTrade = profile.trades[0]?.name ?? '';
  const trade = firstTrade && extraTrades ? `${firstTrade} ${t('home.moreTrades', { count: extraTrades })}` : firstTrade;
  const initial = Array.from(profile.lastName.trim())[0];
  const name = initial ? `${profile.firstName} ${upperAzSafe(initial)}.` : profile.firstName;
  const title = [name, trade].filter(Boolean).join(' • ');
  // The recenter button sits outside the clipping map view: Android draws an elevated child of an overflow-hidden
  // view with a square shadow.
  return (
    <View testID="home-map">
      <View style={styles.mapBox}>
        <TfMapView ref={mapRef} style={styles.map} region={region} bottomInset={SHEET_OVERLAP}>
          {position ? <MapPin coordinate={{ latitude: position.lat, longitude: position.lng }} kind="self" /> : null}
        </TfMapView>
        <View pointerEvents="box-none" style={styles.pillRow}>
          <MapPill style={styles.pill}>
            <View style={styles.pillDot} />
            <AppText variant="small" color="textInverse" style={styles.pillName} numberOfLines={1} testID="home-identity">
              {title}
            </AppText>
          </MapPill>
        </View>
      </View>
      {region ? (
        <MapFab
          icon="locate"
          onPress={() => mapRef.current?.animateToRegion(region, 400)}
          accessibilityLabel={t('common:actions.recenter')}
          style={styles.recenter}
          testID="home-recenter"
        />
      ) : null}
    </View>
  );
}

/** "Bu gün": jobs, earnings and platform fees ("Haqq", UX-P12) as grey numeric tiles. */
function TodayStats({ profile }: { profile: ProProfile }) {
  const { t, locale } = useT();
  const client = useApi();
  const stats = useQuery({ queryKey: qk.statsToday, queryFn: () => client.call(api.pro.statsToday), refetchInterval: 60_000 });
  const tiles = todayTiles(profile);
  // With a zero platform fee (admin setting) there is nothing to count: no "0 ₼" fees tile.
  const noFees = usePublicConfig().data?.requestFee === 0 && stats.data?.fees === 0;
  return (
    <View testID="home-today">
      <AppText variant="h3">{t('home.today')}</AppText>
      {stats.data ? (
        <View style={styles.stats}>
          <Stat value={String(stats.data.jobs)} label={t('home.statJobs')} testID="stat-jobs" />
          {tiles.earnings ? <Stat value={formatMoney(stats.data.earnings, locale, { compact: true })} label={t('home.statEarnings')} testID="stat-earnings" /> : null}
          {tiles.fees && !noFees ? <Stat value={formatMoney(Math.abs(stats.data.fees), locale, { compact: true })} label={t('home.statFees')} testID="stat-fees" /> : null}
        </View>
      ) : stats.isError ? (
        <AppText variant="small" color="textMuted">
          {errorMessage(t, stats.error)}
        </AppText>
      ) : (
        <LoadingState />
      )}
    </View>
  );
}

function Stat({ value, label, testID }: { value: string; label: string; testID?: string }) {
  return (
    <View style={styles.stat} testID={testID}>
      <AppText variant="h2" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

/**
 * "Balans 34,00 ₼" with "Sifariş qəbul edə bilərsiniz" (or, under the platform fee, "Sifariş qəbul edə bilməzsiniz"
 * and the reason) and a grey "Balansı artır" (board U-B0).
 */
function BalanceCard({ posted, low, requestFee }: { posted: number; low: boolean; requestFee: number }) {
  const { t, locale } = useT();
  const cashOnly = useCashOnly();
  return (
    <Card style={styles.block} testID="home-balance">
      <View style={styles.balanceRow}>
        <View style={styles.flex}>
          <AppText variant="small" color="textMuted">
            {t('home.balance')}
          </AppText>
          <AppText variant="h2" testID="home-balance-amount">
            {formatMoney(posted, locale)}
          </AppText>
        </View>
        <View style={[styles.statePill, low ? styles.statePillLow : null]} testID="home-balance-state">
          <AppText variant="caption" color={low ? 'danger' : 'text'} numberOfLines={2}>
            {t(low ? 'home.cannotAccept' : 'home.canAccept')}
          </AppText>
        </View>
      </View>
      {low ? (
        <AppText variant="small" color="danger" style={styles.companyLine} testID="home-low-balance">
          {t('home.lowBalance', { fee: formatMoney(requestFee, locale, { compact: true }) })}
        </AppText>
      ) : null}
      {/* Cash-only server (no card payments): no top-up to offer. */}
      {cashOnly ? null : (
        <Button variant="secondary" title={t('home.topUp')} onPress={() => router.push('/balance' as never)} style={styles.topup} testID="home-topup" />
      )}
    </Card>
  );
}

function DeviceSetupLink() {
  const { t } = useT();
  return (
    <Card padded={false} style={styles.block}>
      <ListItem
        title={t('device.title')}
        subtitle={t('device.subtitle')}
        left={<Ionicons name="phone-portrait-outline" size={22} color={colors.primary} />}
        chevron
        divider={false}
        onPress={() => router.push('/device-setup')}
        testID="home-device-setup"
      />
    </Card>
  );
}

/** Shortcut to the running job ("Aktiv sifariş #2847 · Yoldayam"); errors are silent (the orders tab shows them). */
function ActiveJobCard() {
  const { t } = useT();
  // Same cache entry as the Orders tab (useJobPages): the shortcut is the first active job of the first page.
  const active = useJobPages('active', null, { refetchInterval: 60_000 });
  const job = active.data?.pages[0]?.items[0];
  if (!job) return null;
  return (
    <Card style={styles.activeCard} onPress={() => router.push(`/job/${job.id}` as never)} testID="home-active-job">
      <View style={styles.activeRow}>
        <Ionicons name="construct-outline" size={22} color={colors.primary} />
        <AppText variant="bodyStrong" style={styles.activeText} numberOfLines={1}>
          {t('job.title', { number: job.requestNumber })}
        </AppText>
        <JobStatusBadge job={job} testID="home-active-job-status" />
      </View>
      <AppText variant="small" color="textMuted" style={styles.companyLine} numberOfLines={1}>
        {job.address.formatted}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm },
  heroBottom: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  body: { padding: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs, marginBottom: spacing.md },
  chip: { backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
  },
  statusOn: { borderColor: colors.primary },
  switchHit: { minWidth: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
  track: { width: 52, height: 30, borderRadius: 15, backgroundColor: colors.border, padding: 3, justifyContent: 'center' },
  trackOn: { backgroundColor: colors.primary },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surface, ...shadows.card },
  knobOn: { alignSelf: 'flex-end' },
  switchLabel: { marginTop: 2 },
  mapBox: { height: 340, overflow: 'hidden', backgroundColor: colors.surfaceMuted },
  map: { flex: 1 },
  pillRow: { position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, alignItems: 'center' },
  pill: { maxWidth: '100%' },
  pillDot: { width: 8, height: 8, borderRadius: 4, marginRight: spacing.sm, backgroundColor: colors.textInverse },
  pillName: { flexShrink: 1 },
  recenter: { position: 'absolute', right: spacing.md, bottom: SHEET_OVERLAP + spacing.md },
  /** "Bu gün" as a bottom sheet over the online map (U-B1). */
  sheet: {
    marginTop: -SHEET_OVERLAP,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    ...shadows.sheet,
  },
  block: { marginTop: spacing.md },
  activeCard: { marginBottom: spacing.md },
  companyLine: { marginTop: spacing.sm },
  stats: { flexDirection: 'row', marginTop: spacing.md, gap: spacing.sm },
  stat: { flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: radii.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, alignItems: 'center' },
  balanceRow: { flexDirection: 'row', alignItems: 'center' },
  statePill: { maxWidth: '55%', backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginLeft: spacing.sm },
  statePillLow: { backgroundColor: colors.dangerSoft },
  topup: { marginTop: spacing.md },
  flex: { flex: 1 },
  activeRow: { flexDirection: 'row', alignItems: 'center' },
  activeText: { flex: 1, marginHorizontal: spacing.sm },
});
