import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { api, formatMoney } from '@tezfiks/shared';
import {
  AppText,
  Banner,
  BottomSheet,
  Button,
  Card,
  ErrorState,
  Header,
  Keypad,
  LoadingState,
  Screen,
  colors,
  errorMessage,
  newIdempotencyKey,
  radii,
  spacing,
  useApi,
  useT,
  useToast,
} from '@tezfiks/mobile';
import { canEnterPrice } from '../../../lib/jobs';
import { priceTotals, validatePrice, type PriceDraft, type PriceField } from '../../../lib/price';
import { useJob } from '../../../hooks/useJob';
import { qk } from '../../../hooks/queries';

function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

type PriceBody = NonNullable<ReturnType<typeof validatePrice>['body']>;

/**
 * "İşi tamamla" (board 03 B4): İş haqqı and Material xərci with the live Yekun məbləğ and the warning in the scrolling
 * part; the keypad and "Qiyməti təsdiqlə və işi bitir" (POST .../price, idempotent) pinned under it. Company jobs:
 * only the side named by the company setting reaches this form (a worker of a MANAGER-priced company never sees it).
 */
export default function PriceEntry() {
  const { t, locale } = useT();
  const client = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id: string; companyId?: string }>();
  const id = typeof params.id === 'string' ? params.id : undefined;
  const companyId = typeof params.companyId === 'string' && params.companyId ? params.companyId : null;
  const data = useJob(id, companyId);
  const job = data.job;
  const [draft, setDraft] = useState<PriceDraft>({ labor: '', materials: '' });
  const [field, setField] = useState<PriceField>('labor');
  // Set by a refused "Qiyməti təsdiqlə": from then on the amount is checked on every key (TZ-009).
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState<PriceBody | null>(null);
  // One Idempotency-Key per distinct body: a retry of the same amount replays the stored result (a lost response is
  // safe), while a corrected amount gets a fresh key instead of IDEMPOTENCY_CONFLICT.
  const keyFor = useRef<{ body: string; key: string } | null>(null);

  const totals = priceTotals(draft);
  const allowed = !!job && canEnterPrice(job, data.role, data.finalPriceEntry);
  // TZ-009: the error is not kept as a text of its own (it stayed on screen after the amount was typed). It is derived
  // from the amount on screen: shown after a refused "Qiyməti təsdiqlə" for as long as the amount is still not valid.
  const validation = validatePrice(draft, { allowZero: !!job?.isGuaranteeFix });
  const error = checking && validation.error ? t(`price.errors.${validation.error}`) : null;

  // The price cannot be changed once sent, so "Qiyməti təsdiqlə" first shows the total for review.
  const review = () => {
    if (!job || saving) return;
    if (!validation.body) {
      setChecking(true);
      return;
    }
    setChecking(false);
    setReviewing(validation.body);
  };

  const submit = async (body: PriceBody) => {
    if (!job) return;
    setReviewing(null);
    const bodyId = JSON.stringify(body);
    if (keyFor.current?.body !== bodyId) keyFor.current = { body: bodyId, key: newIdempotencyKey() };
    const idempotencyKey = keyFor.current.key;
    setSaving(true);
    try {
      const a = companyId
        ? await client.call(api.company.enterPrice, { params: { companyId, id: job.id }, body, idempotencyKey })
        : await client.call(api.pro.enterPrice, { params: { id: job.id }, body, idempotencyKey });
      if (companyId) queryClient.setQueryData(qk.companyAssignment(companyId, a.id), a);
      else queryClient.setQueryData(qk.assignment(a.id), a);
      void queryClient.invalidateQueries({ queryKey: ['pro', 'assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['company'] });
      toast.show(t('price.sent'), { kind: 'success' });
      back();
    } catch (err) {
      toast.show(errorMessage(t, err), { kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // UX-P16: the field the keypad types into is outlined (2 dp primary border) and tagged "redaktə olunur".
  const row = (f: PriceField, label: string) => {
    const active = field === f;
    return (
      <Pressable
        onPress={() => setField(f)}
        style={styles.priceRow}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        testID={`price-${f}`}
      >
        <View style={styles.labelRow}>
          <AppText variant="small" color="textMuted" style={styles.flex}>
            {label}
          </AppText>
          {active ? (
            <View style={styles.editingTag} testID={`price-${f}-editing`}>
              <AppText variant="caption">{t('price.editing')}</AppText>
            </View>
          ) : null}
        </View>
        <View style={[styles.field, active ? styles.fieldOn : null]} testID={`price-${f}-field`}>
          <AppText variant="h3" testID={`price-${f}-value`}>
            {formatMoney(f === 'labor' ? totals.labor : totals.materials, locale)}
          </AppText>
        </View>
      </Pressable>
    );
  };

  // TZ-010: the keypad is pinned together with the confirm button instead of ending the scrolling content, where its
  // last row (". 0 ⌫") slid under the button on a 360x780 dp screen. Pinned, all twelve keys are in view without
  // scrolling, also on shorter phones: there only the amounts and the warning above the keys scroll. The error line
  // sits right over the keys for the same reason: it has to be seen without scrolling.
  const footer = allowed ? (
    <View testID="price-footer">
      {error ? (
        <AppText variant="small" color="danger" align="center" accessibilityLiveRegion="polite" style={styles.error} testID="price-error">
          {error}
        </AppText>
      ) : null}
      <Keypad value={draft[field]} onChange={(v) => setDraft((d) => ({ ...d, [field]: v }))} testID="price-keypad" />
      <Button title={t('price.submit')} onPress={review} loading={saving} style={styles.submit} testID="price-submit" />
    </View>
  ) : undefined;

  return (
    <Screen scroll testID="price-screen" footer={footer}>
      <Header title={job ? t('price.title', { number: job.requestNumber }) : t('price.total')} subtitle={t('price.subtitle')} onBack={back} />
      {data.isLoading ? <LoadingState /> : null}
      {data.isError ? <ErrorState error={data.error} message={errorMessage(t, data.error)} onRetry={() => void data.refetch()} /> : null}
      {job && !allowed ? <Banner tone="info" message={t('price.notAllowed')} testID="price-not-allowed" /> : null}
      {job && allowed ? (
        <View>
          <Card>
            {row('labor', t('price.labor'))}
            {row('materials', t('price.materials'))}
            <View style={styles.totalRow}>
              <AppText variant="bodyStrong" style={styles.flex}>
                {t('price.total')}
              </AppText>
              <AppText variant="numeric" numberOfLines={1} adjustsFontSizeToFit testID="price-total">
                {formatMoney(totals.total, locale)}
              </AppText>
            </View>
          </Card>
          {job.isGuaranteeFix ? <Banner tone="info" message={t('price.guaranteeFix')} /> : null}
          {/* Board U-B4: an outlined grey box with a warning icon. */}
          <View style={styles.warning} testID="price-warning">
            <Ionicons name="warning-outline" size={18} color={colors.text} />
            <AppText variant="small" style={styles.warningText}>
              {t('price.warning')}
            </AppText>
          </View>
        </View>
      ) : null}
      <BottomSheet visible={!!reviewing} onClose={() => setReviewing(null)} title={t('price.confirm.title')} testID="price-confirm-sheet">
        {reviewing ? (
          <View>
            <AppText variant="body" testID="price-confirm-body">
              {t('price.confirm.body', {
                total: formatMoney(reviewing.labor + reviewing.materials, locale),
                labor: formatMoney(reviewing.labor, locale),
                materials: formatMoney(reviewing.materials, locale),
              })}
            </AppText>
            <View style={styles.confirmRow}>
              <Button
                variant="outline"
                title={t('price.confirm.edit')}
                onPress={() => setReviewing(null)}
                fullWidth={false}
                style={styles.confirmAction}
                testID="price-confirm-edit"
              />
              <Button
                title={t('price.confirm.send')}
                onPress={() => void submit(reviewing)}
                fullWidth={false}
                style={styles.confirmAction}
                testID="price-confirm-send"
              />
            </View>
          </View>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Height budget (TZ-010), in dp. Pinned block: footer padding 36 + keypad 4 x 60 + gap 8 + button 52 = 336, and 20
  // more while the error line shows. Scrolling part down to "Yekun məbləğ": top padding 12 + header 84 + card 245 = 341.
  // On a 360x780 screen the status and navigation bars take 48 to 80, which leaves 344 to 376 for the scrolling part
  // even with the error line, so both amounts and the total stay in view above the keypad and only the warning box
  // scrolls. The rows of the card are this tight (2 dp row padding, 48 dp fields) to keep that true.
  priceRow: { paddingVertical: spacing.xxs },
  labelRow: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  editingTag: { backgroundColor: colors.surfaceMuted, borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  // The same 2 dp border in both states (transparent when idle), so switching fields does not shift the layout.
  field: {
    marginTop: spacing.xs,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surfaceMuted,
  },
  fieldOn: { borderColor: colors.primary, backgroundColor: colors.surface },
  totalRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.sm },
  warning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.md,
  },
  warningText: { flex: 1, marginLeft: spacing.sm },
  error: { marginBottom: spacing.xs },
  submit: { marginTop: spacing.sm },
  confirmRow: { flexDirection: 'row', marginTop: spacing.lg },
  confirmAction: { flex: 1, marginHorizontal: spacing.xs },
});
