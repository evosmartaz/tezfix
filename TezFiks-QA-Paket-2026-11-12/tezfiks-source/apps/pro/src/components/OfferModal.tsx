import React, { useEffect } from 'react';
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDateTime, formatMoney, shortName, type OfferView } from '@tezfiks/shared';
import {
  AppText,
  Badge,
  Banner,
  Button,
  ModalToastHost,
  colors,
  countdownProgress,
  radii,
  shadows,
  spacing,
  useCountdown,
  useT,
} from '@tezfiks/mobile';
import { distanceKm, offerAddressLine, offerWindowSec } from '../lib/offers';
import { setOfferCardVisible } from '../online/alert';

export interface OfferModalProps {
  offer: OfferView | null;
  waiting: number;
  accepting: boolean;
  /** Failed accept of this offer: shown inside the modal (it is drawn above the toast host). */
  error?: { code: string; message: string } | null;
  onAccept: (offer: OfferView) => void;
  onDecline: (offer: OfferView) => void;
  /** "Balansı artır" next to an insufficient balance error. */
  onTopUp?: () => void;
}

function Row({ label, value, sub, testID }: { label: string; value: string; sub?: string | null; testID: string }) {
  return (
    <View style={styles.rowBlock}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      <AppText variant="h3" testID={testID}>
        {value}
      </AppText>
      {sub ? (
        <AppText variant="small" color="textMuted" testID={`${testID}-sub`}>
          {sub}
        </AppText>
      ) : null}
    </View>
  );
}

/** "0:12" in the red countdown pill. */
function pillTime(left: number): string {
  const s = Math.max(0, Math.floor(left));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Board U-B2 "Yeni sifariş" (UX-P01): a bottom sheet whose content scrolls while "İmtina et" / "Qəbul et" stay pinned
 * at the bottom, so the sheet never runs off a small screen. Title with the red countdown pill and progress bar;
 * Xidmət / Ərazi və ünvan (district · street, UX-P06) / Məsafə / Müştəri; the earnings box (the platform never prices
 * work: the price is agreed on site, UX-P05) and the fee box. No phone and no flat details (spec 4.4).
 */
export function OfferModal(props: OfferModalProps) {
  if (!props.offer) return null;
  return <OfferSheet {...props} offer={props.offer} />;
}

function OfferSheet({ offer, waiting, accepting, error, onAccept, onDecline, onTopUp }: OfferModalProps & { offer: OfferView }) {
  const { t, locale } = useT();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const left = useCountdown(offer.expiresAt);
  const progress = countdownProgress(left, offerWindowSec(offer));

  // UX-P19: while this card is on screen the server's OFFER_NEW push gets no heads-up banner.
  useEffect(() => {
    setOfferCardVisible('solo', true);
    return () => setOfferCardVisible('solo', false);
  }, []);

  const km = distanceKm(offer.distanceM);
  const distance = [
    km !== null ? t('offer.km', { km: locale === 'en' ? km.toFixed(1) : km.toFixed(1).replace('.', ',') }) : null,
    offer.etaMin !== null ? t('offer.eta', { min: offer.etaMin }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const rating = offer.customer.ratingAvg !== null ? ` · ★ ${offer.customer.ratingAvg.toFixed(1)}` : '';
  const customer = `${shortName(offer.customer.firstName, offer.customer.lastInitial)}${rating}`;
  const meta = `${t('offer.number', { number: offer.requestNumber })}${waiting > 0 ? ` · ${t('offer.waiting', { count: waiting })}` : ''}`;

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={() => undefined}>
      <View style={styles.backdrop} testID="offer-modal">
        <View style={[styles.sheet, { maxHeight: Math.max(360, height - insets.top - spacing.xl) }]}>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} bounces={false} testID="offer-scroll">
            <View style={styles.titleRow}>
              <AppText variant="h1" style={styles.flex}>
                {t('offer.title')}
              </AppText>
              {/* UX-P18: TalkBack announces the remaining time as it changes (polite live region). */}
              <View
                style={styles.timerPill}
                accessible
                accessibilityLabel={t('offer.countdown', { count: left })}
                accessibilityLiveRegion="polite"
                testID="offer-countdown"
              >
                <Ionicons name="time-outline" size={16} color={colors.danger} />
                <AppText variant="bodyStrong" color="danger" style={styles.timerText} testID="offer-countdown-text">
                  {pillTime(left)}
                </AppText>
              </View>
            </View>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${progress * 100}%` }]} testID="offer-countdown-bar" />
            </View>
            <View style={styles.metaRow}>
              <AppText variant="small" color="textMuted" style={styles.flex}>
                {meta}
              </AppText>
              {offer.isEmergency ? <Badge label={t('offer.emergency')} tone="danger" testID="offer-emergency" /> : null}
            </View>
            <Row label={t('offer.service')} value={offer.category.name} sub={offer.descriptionShort || null} testID="offer-service" />
            <Row label={t('offer.address')} value={offerAddressLine(offer.address)} testID="offer-address" />
            {distance ? <Row label={t('offer.distance')} value={distance} testID="offer-distance" /> : null}
            <Row label={t('offer.customer')} value={customer} testID="offer-customer" />
            {offer.timing === 'SCHEDULED' && offer.scheduledAt ? (
              <Row label={t('offer.scheduledAt')} value={formatDateTime(offer.scheduledAt)} testID="offer-scheduled" />
            ) : null}
            <View style={[styles.box, styles.earnBox]} testID="offer-earnings">
              <Ionicons name="wallet-outline" size={20} color={colors.text} />
              <View style={styles.boxText}>
                <AppText variant="bodyStrong">{t('offer.priceOnSite')}</AppText>
                <AppText variant="small" color="textMuted">
                  {t('offer.priceOnSiteHint')}
                </AppText>
              </View>
            </View>
            {/* A zero platform fee (admin setting, guarantee re-fix) reserves nothing: no warning. */}
            {offer.fee > 0 ? (
              <View style={[styles.box, styles.feeBox]} testID="offer-fee">
                <Ionicons name="warning-outline" size={20} color={colors.text} />
                <AppText variant="small" style={[styles.boxText, styles.feeText]}>
                  {t('offer.feeWarning', { fee: formatMoney(offer.fee, locale, { compact: true, plain: true }) })}
                </AppText>
              </View>
            ) : null}
          </ScrollView>
          <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
            {error ? (
              <View style={styles.error}>
                <Banner tone="danger" icon="alert-circle-outline" message={error.message} testID="offer-error" />
                {error.code === 'INSUFFICIENT_BALANCE' && onTopUp ? (
                  <Button variant="dark" size="sm" title={t('home.topUp')} onPress={onTopUp} disabled={accepting} testID="offer-topup" />
                ) : null}
              </View>
            ) : null}
            <View style={styles.actions}>
              <Button
                variant="outline"
                title={t('offer.decline')}
                onPress={() => onDecline(offer)}
                disabled={accepting}
                style={styles.action}
                fullWidth={false}
                testID="offer-decline"
              />
              <Button
                title={t('offer.accept')}
                onPress={() => onAccept(offer)}
                loading={accepting}
                style={styles.action}
                fullWidth={false}
                testID="offer-accept"
              />
            </View>
          </View>
        </View>
        {/* The modal covers the root toast host: e.g. "already taken" stays visible while the next offer is shown. */}
        <ModalToastHost />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    overflow: 'hidden',
    ...shadows.sheet,
  },
  // flexGrow 0: as tall as its content, and it shrinks (and scrolls) when the sheet hits its max height
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.lg },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginLeft: spacing.sm,
  },
  timerText: { marginLeft: spacing.xs },
  track: { height: 6, borderRadius: radii.pill, backgroundColor: colors.border, marginTop: spacing.md, overflow: 'hidden' },
  bar: { height: 6, borderRadius: radii.pill, backgroundColor: colors.danger },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  rowBlock: { marginTop: spacing.lg },
  box: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: radii.md, padding: spacing.md, marginTop: spacing.lg },
  earnBox: { backgroundColor: colors.surfaceMuted },
  feeBox: { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.borderStrong, marginTop: spacing.md },
  boxText: { flex: 1, marginLeft: spacing.md },
  feeText: { color: colors.accentText },
  footer: { borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: colors.surface },
  error: { marginBottom: spacing.md },
  actions: { flexDirection: 'row' },
  action: { flex: 1, marginHorizontal: spacing.xs },
});
