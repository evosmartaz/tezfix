import React, { useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatDate, formatMoney, formatPhone, shortName, type ProAssignment } from '@tezfiks/shared';
import {
  AppText,
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  TextField,
  colors,
  formatCountdown,
  newIdempotencyKey,
  openNavigation,
  openWaze,
  radii,
  spacing,
  useT,
} from '@tezfiks/mobile';
import { addressDetails, addressLine, cancelInfo, jobFeeState, navigationTargets, statusTone, type JobVisibility } from '../lib/jobs';

/** Whose job the viewer looks at: their own ("Yoldayam", 1st person, UX-P14) or a company worker's (manager views). */
export type StatusPerspective = 'self' | 'manager';

/** Status label of an assignment: 1st person for the handyman's own job, 3rd person ("Usta yolda") for a manager. */
export function jobStatusLabel(t: (key: string) => string, status: ProAssignment['status'], perspective: StatusPerspective = 'self'): string {
  return perspective === 'manager' ? t(`common:assignmentStatus.${status}`) : t(`job.status.${status}`);
}

/** Status pill of an assignment ("Yoldayam", "İşi tamamladım" ...; "Usta yolda" for a manager). */
export function JobStatusBadge({
  job,
  perspective = 'self',
  testID = 'job-status',
}: {
  job: Pick<ProAssignment, 'status'>;
  perspective?: StatusPerspective;
  testID?: string;
}) {
  const { t } = useT();
  return <Badge label={jobStatusLabel(t, job.status, perspective)} tone={statusTone(job.status)} testID={testID} />;
}

/**
 * Customer card (board U-B3): photo, first name and initial, the address lines and an outlined 48 dp chat button;
 * rating, phone and chat only where the viewer may see them (spec 4.4). Before contact unlock a line explains when
 * they open. A company worker's card (limited) shows only the name and photo.
 */
export function CustomerCard({
  job,
  visibility,
  limited,
  onChat,
  withAddress,
}: {
  job: ProAssignment;
  visibility: JobVisibility;
  limited: boolean;
  onChat?: () => void;
  /** Shows the address under the name (U-B3), so it is not repeated in a card of its own. */
  withAddress?: boolean;
}) {
  const { t } = useT();
  const c = job.customer;
  const name = shortName(c.firstName, c.lastInitial);
  const sub = [c.type === 'COMPANY' && c.companyName ? c.companyName : null, visibility.customerRating && c.ratingAvg !== null ? `★ ${c.ratingAvg.toFixed(1)}` : null]
    .filter(Boolean)
    .join(' • ');
  const phone = visibility.customerPhone ? job.customerPhone : null;
  const chat = !limited && visibility.chat && onChat ? onChat : null;
  return (
    <Card style={styles.block} testID="job-customer">
      <View style={styles.row}>
        <Avatar uri={c.photo?.url} firstName={c.firstName} lastName={c.lastInitial} size={48} />
        <View style={styles.flexText}>
          {limited ? (
            <AppText variant="caption" color="textMuted">
              {t('job.customer')}
            </AppText>
          ) : null}
          <AppText variant="h3" testID="job-customer-name">
            {name}
          </AppText>
          {sub ? (
            <AppText variant="small" color="textMuted" testID="job-customer-sub">
              {sub}
            </AppText>
          ) : null}
          {withAddress ? (
            <View style={styles.lineXs}>
              <AddressBlock job={job} caption={false} />
            </View>
          ) : null}
        </View>
        {chat ? (
          <Pressable
            onPress={chat}
            style={({ pressed }) => [styles.iconButton, pressed ? styles.iconButtonPressed : null]}
            accessibilityRole="button"
            accessibilityLabel={t('job.openChat')}
            hitSlop={4}
            testID="job-chat"
          >
            <Ionicons name="chatbox-outline" size={22} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      {!limited && phone ? (
        // The number on a line of its own: inside the call button it was cut off ("Zəng et · 050 1…").
        <View style={[styles.row, styles.phoneRow]}>
          <Ionicons name="call-outline" size={18} color={colors.primary} />
          <View style={styles.phoneText}>
            <AppText variant="caption" color="textMuted">
              {t('job.customerPhone')}
            </AppText>
            <AppText variant="bodyStrong" selectable testID="job-customer-phone">
              {formatPhone(phone)}
            </AppText>
          </View>
        </View>
      ) : null}
      {limited ? null : phone ? (
        <View style={styles.actions}>
          <Button
            variant="secondary"
            size="sm"
            title={t('job.call')}
            onPress={() => void Linking.openURL(`tel:${phone}`)}
            accessibilityHint={formatPhone(phone)}
            testID="job-call"
          />
        </View>
      ) : visibility.chat ? null : (
        <AppText variant="small" color="textMuted" style={styles.line} testID="job-contact-locked">
          {t('job.contactLocked')}
        </AppText>
      )}
    </Card>
  );
}

/**
 * Address after acceptance (spec 4.4): the same "district · street" line the offer showed (UX-P06), then the flat
 * details line and the customer's note.
 */
export function AddressBlock({ job, testID = 'job-address', caption = true }: { job: ProAssignment; testID?: string; caption?: boolean }) {
  const { t } = useT();
  const details = addressDetails(job.address, {
    block: t('job.addressParts.block'),
    entrance: t('job.addressParts.entrance'),
    floor: t('job.addressParts.floor'),
    apartment: t('job.addressParts.apartment'),
    intercom: t('job.addressParts.intercom'),
  });
  return (
    <View>
      {caption ? (
        <AppText variant="caption" color="textMuted">
          {t('job.address')}
        </AppText>
      ) : null}
      <AppText variant="bodyStrong" testID={testID}>
        {addressLine(job.address)}
      </AppText>
      {details ? (
        <AppText variant="small" testID={`${testID}-details`}>
          {details}
        </AppText>
      ) : null}
      {job.address.note ? (
        <AppText variant="small" color="textMuted">
          {t('job.addressNote', { note: job.address.note })}
        </AppText>
      ) : null}
    </View>
  );
}

/** Board 04 "Google Maps / Waze / Paylaş". */
export function NavButtons({ job, title }: { job: ProAssignment; title?: string }) {
  const { t } = useT();
  const n = navigationTargets(job.address, title);
  const items: Array<{ key: string; label: string; icon: React.ComponentProps<typeof Ionicons>['name']; onPress: () => void }> = [
    { key: 'google', label: t('job.nav.google'), icon: 'location-outline', onPress: () => void openNavigation(job.address.lat, job.address.lng) },
    { key: 'waze', label: t('job.nav.waze'), icon: 'navigate-outline', onPress: () => void openWaze(job.address.lat, job.address.lng).catch(() => Linking.openURL(n.web)) },
    { key: 'share', label: t('job.nav.share'), icon: 'arrow-redo-outline', onPress: () => void Share.share({ message: n.shareMessage }).catch(() => undefined) },
  ];
  return (
    <View style={[styles.row, styles.block]} testID="job-nav">
      {items.map((it) => (
        <Pressable key={it.key} onPress={it.onPress} style={styles.navTile} accessibilityRole="button" testID={`job-nav-${it.key}`}>
          <Ionicons name={it.icon} size={20} color={colors.text} />
          <AppText variant="small" style={styles.navLabel}>
            {it.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

/** Description and problem photos (FULL views only). */
export function DescriptionBlock({ job }: { job: ProAssignment }) {
  const { t } = useT();
  if (!job.description && !job.photos.length) return null;
  return (
    <View style={styles.line} testID="job-description-block">
      <AppText variant="caption" color="textMuted">
        {t('job.description')}
      </AppText>
      {job.description ? (
        <AppText variant="body" testID="job-description">
          {job.description}
        </AppText>
      ) : null}
      {job.photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.line}>
          {job.photos.map((p) => (
            <Image key={p.id} source={{ uri: p.url }} style={styles.photo} testID={`job-photo-${p.id}`} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Final price, payment, tip, guarantee and fee (FULL views; never for company workers). */
export function MoneyBlock({ job, visibility }: { job: ProAssignment; visibility: JobVisibility }) {
  const { t, locale } = useT();
  const price = visibility.price ? job.price : null;
  // A zero fee (admin setting, guarantee re-fix) is not a fee to report: no "Platforma haqqı: 0 ₼" row. The state
  // depends on the job as well as on the fee flags: the reserve of a cancelled job was returned (TZ-022).
  const feeState = visibility.fee ? jobFeeState(job) : null;
  const fee = feeState && job.fee ? job.fee : null;
  if (!price && !fee) return null;
  return (
    <Card style={styles.block} testID="job-money">
      {price ? (
        <View testID="job-price">
          <View style={styles.row}>
            <AppText variant="bodyStrong" style={styles.flex}>
              {t('job.price')}
            </AppText>
            <AppText variant="h3" color="primary" testID="job-price-total">
              {formatMoney(price.total, locale)}
            </AppText>
          </View>
          <AppText variant="small" color="textMuted">
            {t('job.priceLine', { labor: formatMoney(price.labor, locale), materials: formatMoney(price.materials, locale) })}
          </AppText>
          {job.paymentMethod ? (
            <AppText variant="small" style={styles.line}>
              {t('job.paymentMethod', { method: t(`common:paymentMethod.${job.paymentMethod}`) })}
            </AppText>
          ) : null}
          {job.paymentStatus && job.paymentStatus !== 'SUCCEEDED' ? (
            <AppText variant="small" color={job.paymentStatus === 'CREATED' ? 'textMuted' : 'danger'} testID="job-payment-status">
              {t(`common:paymentStatus.${job.paymentStatus}`)}
            </AppText>
          ) : null}
          {job.tipAmount ? (
            <AppText variant="small" color="primary">
              {t('job.tip', { amount: formatMoney(job.tipAmount, locale) })}
            </AppText>
          ) : null}
          {job.guaranteeUntil ? (
            <AppText variant="small" color="textMuted">
              {t('job.guaranteeUntil', { date: formatDate(job.guaranteeUntil) })}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {fee ? (
        // Board U-B3: a grey info row with an (i) icon, not a red/coloured line.
        <View style={[styles.feeRow, price ? styles.line : null]}>
          <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
          <AppText variant="small" color="textMuted" style={styles.feeText} testID="job-fee">
            {`${t('job.fee', { amount: formatMoney(fee.amount, locale, { compact: true }) })} · ${t(`job.feeState.${feeState}`)}`}
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Provider cancel (spec 4.1): shows the free window countdown; after it the fee stays and a strike is added. The
 * confirmation sheet keeps one idempotency key per opening, so a double tap cannot cancel twice. A job without a
 * platform fee (fee amount 0: zero fee setting or a guarantee re-fix) gets the texts without the fee part.
 */
export function CancelSection({
  job,
  serverNowMs,
  onCancel,
}: {
  job: ProAssignment;
  serverNowMs: number;
  onCancel: (reason: string | undefined, idempotencyKey: string) => Promise<void>;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef<string>(newIdempotencyKey());
  const info = cancelInfo(job, serverNowMs);
  if (!info.allowed) return null;
  const noFee = job.fee?.amount === 0;
  return (
    <View style={styles.block} testID="job-cancel-section">
      {/* Board U-B3: the red text button first, the free-window line under it. */}
      <Button
        variant="dangerText"
        title={t('job.cancel.button')}
        onPress={() => {
          key.current = newIdempotencyKey();
          setOpen(true);
        }}
        testID="job-cancel"
      />
      <AppText variant="small" color={info.free ? 'textMuted' : 'danger'} align="center" testID="job-cancel-info">
        {info.free ? t('job.cancel.free', { time: formatCountdown(info.freeSecondsLeft) }) : t(noFee ? 'job.cancel.paidNoFee' : 'job.cancel.paid')}
      </AppText>
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={t('job.cancel.title')} testID="job-cancel-sheet">
        <AppText variant="body" testID="job-cancel-body">
          {info.free ? t(noFee ? 'job.cancel.bodyFreeNoFee' : 'job.cancel.bodyFree') : t(noFee ? 'job.cancel.bodyPaidNoFee' : 'job.cancel.bodyPaid')}
        </AppText>
        <View style={styles.line}>
          <TextField label={t('job.cancel.reason')} value={reason} onChangeText={setReason} maxLength={300} testID="job-cancel-reason" />
        </View>
        <View style={styles.row}>
          <Button variant="outline" title={t('job.cancel.keep')} onPress={() => setOpen(false)} fullWidth={false} style={styles.action} testID="job-cancel-keep" />
          <Button
            variant="danger"
            title={t('job.cancel.confirm')}
            loading={busy}
            fullWidth={false}
            style={styles.action}
            onPress={async () => {
              setBusy(true);
              try {
                await onCancel(reason.trim() || undefined, key.current);
                setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
            testID="job-cancel-confirm"
          />
        </View>
      </BottomSheet>
    </View>
  );
}

export const jobStyles = StyleSheet.create({
  block: { marginTop: spacing.md },
  line: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});

const styles = StyleSheet.create({
  block: { marginTop: spacing.md },
  line: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  flexText: { flex: 1, marginLeft: spacing.md },
  lineXs: { marginTop: spacing.xs },
  iconButton: {
    width: 48,
    height: 48,
    marginLeft: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonPressed: { backgroundColor: colors.surfaceMuted },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  feeText: { flex: 1, marginLeft: spacing.xs },
  actions: { marginTop: spacing.md },
  action: { flex: 1, marginHorizontal: spacing.xs },
  phoneRow: { marginTop: spacing.md },
  phoneText: { flex: 1, marginLeft: spacing.sm },
  navTile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    marginHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  navLabel: { marginTop: spacing.xs },
  photo: { width: 88, height: 88, borderRadius: radii.md, marginRight: spacing.sm, backgroundColor: colors.border },
});
