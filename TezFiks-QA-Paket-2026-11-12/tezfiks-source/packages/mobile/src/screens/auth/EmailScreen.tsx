import React, { Fragment, useEffect, useState, type ComponentProps } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, normalizeEmail } from '@tezfiks/shared';
import { otpFlowStore } from '../../auth/flow';
import { getExtra } from '../../config';
import { errorCodeOf, errorMessage } from '../../errors';
import { useT } from '../../i18n';
import { useRuntime } from '../../runtime';
import { translateParts } from '../../textParts';
import { colors, fonts, radii, spacing } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { LanguagePicker } from '../../ui/LanguagePicker';
import { Screen } from '../../ui/Screen';
import { AppText } from '../../ui/Text';
import { TextField } from '../../ui/TextField';

export interface EmailScreenProps {
  /** Called after the code was requested; navigate to the OTP screen. */
  onCodeSent: () => void;
  /** Brand name next to the logo; defaults to the app name from the app namespace. */
  brand?: string;
  /** Icons for the three promises, in order; each app's promises differ (the pro app's are about fees and pricing, TZ-006). */
  featureIcons?: readonly [EmailFeatureIcon, EmailFeatureIcon, EmailFeatureIcon];
}

export type EmailFeatureIcon = ComponentProps<typeof Ionicons>['name'];

/** Errors that are about the typed address: shown under the field. Everything else is not the user's fault (TZ-002). */
const FIELD_ERRORS = new Set(['EMAIL_INVALID', 'VALIDATION_FAILED']);
/** Server/route failures that would otherwise read as "Tapılmadı" under the field, as if the address were unknown (TZ-002). */
const SERVICE_ERRORS = new Set(['NOT_FOUND', 'INTERNAL']);
/** Pause after the last keystroke before an incomplete address is called invalid (TZ-005). */
const INVALID_HINT_DELAY_MS = 1200;

const FEATURES: { key: 'feature1' | 'feature2' | 'feature3'; icon: ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'feature1', icon: 'shield-checkmark-outline' },
  { key: 'feature2', icon: 'time-outline' },
  { key: 'feature3', icon: 'wallet-outline' },
];

/**
 * Login (board A1 layout, App UI.02): logo, Display headline, three promises on a grey card, then the "E-poçt" field,
 * "Davam et" and the terms with underlined links (UX-C14). The 6-digit code is emailed (POST /auth/email/request).
 */
export function EmailScreen({ onCodeSent, brand, featureIcons }: EmailScreenProps) {
  const { t, locale } = useT();
  const runtime = useRuntime();
  const { termsUrl, privacyUrl } = getExtra();
  // Back from the OTP screen ("E-poçtu dəyiş"): the address typed before stays in the field.
  const [email, setEmail] = useState(() => otpFlowStore.getState().challenge?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showInvalid, setShowInvalid] = useState(false);
  const [loading, setLoading] = useState(false);
  const normalized = normalizeEmail(email);
  const invalid = email.trim().length > 0 && !normalized;

  // TZ-005: the button stays disabled for a malformed address, so say why once the user stops typing.
  useEffect(() => {
    if (!invalid) {
      setShowInvalid(false);
      return;
    }
    const timer = setTimeout(() => setShowInvalid(true), INVALID_HINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [email, invalid]);

  const submit = async () => {
    if (invalid) setShowInvalid(true);
    if (!normalized || loading) return;
    setLoading(true);
    setError(null);
    setFormError(null);
    try {
      const res = await runtime.api.call(api.auth.emailOtpRequest, { body: { email: normalized, app: runtime.app, locale } });
      otpFlowStore.getState().setChallenge(res);
      onCodeSent();
    } catch (err) {
      const code = errorCodeOf(err);
      if (FIELD_ERRORS.has(code)) setError(errorMessage(t, err));
      else setFormError(SERVICE_ERRORS.has(code) ? t('common:login.serviceUnavailable') : errorMessage(t, err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll testID="email-screen">
      <View style={styles.top}>
        <View style={styles.logoRow}>
          <View style={styles.logo}>
            <Ionicons name="flash-outline" size={22} color={colors.textInverse} />
          </View>
          <AppText variant="h2" style={styles.brand}>
            {brand ?? t('appName')}
          </AppText>
        </View>
        <LanguagePicker />
      </View>
      <View style={styles.hero} testID="email-hero">
        {/* Display 40/48; a long translation shrinks to three lines instead of pushing the form off small screens. */}
        <AppText variant="display" accessibilityRole="header" numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.7}>
          {t('common:brand.tagline')}
        </AppText>
        <AppText variant="body" color="textMuted" style={styles.lead}>
          {t('auth.lead')}
        </AppText>
        <View style={styles.features}>
          {FEATURES.map((f, i) => (
            <View key={f.key} style={styles.feature}>
              <View style={styles.featureIcon}>
                <Ionicons name={featureIcons?.[i] ?? f.icon} size={18} color={colors.text} />
              </View>
              <AppText variant="bodyStrong" style={styles.featureText}>
                {t(`auth.${f.key}`)}
              </AppText>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.form}>
        <AppText variant="bodyStrong" style={styles.title}>
          {t('common:fields.email')}
        </AppText>
        <AppText variant="small" color="textMuted" style={styles.hint} testID="email-hint">
          {t('common:login.codeViaEmail')}
        </AppText>
        <TextField
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (error) setError(null);
            if (formError) setFormError(null);
            setShowInvalid(false);
          }}
          onBlur={() => {
            if (invalid) setShowInvalid(true);
          }}
          error={error ?? (showInvalid ? t('common:errors.EMAIL_INVALID') : null)}
          placeholder={t('common:login.emailPlaceholder')}
          keyboardType="email-address"
          inputMode="email"
          textContentType="emailAddress"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={254}
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
          accessibilityLabel={t('common:fields.email')}
          testID="email-input"
        />
        {formError ? (
          <AppText variant="small" color="danger" style={styles.formError} accessibilityLiveRegion="polite" testID="email-form-error">
            {formError}
          </AppText>
        ) : null}
        <Button title={t('common:actions.continue')} onPress={() => void submit()} disabled={!normalized} loading={loading} testID="email-continue" />
        {termsUrl && privacyUrl ? (
          <AppText variant="small" color="textMuted" align="center" style={styles.terms} testID="email-terms">
            {translateParts(t, 'auth.termsWithLinks', ['terms', 'privacy']).map((part, i) =>
              typeof part === 'string' ? (
                <Fragment key={i}>{part}</Fragment>
              ) : (
                <AppText
                  key={i}
                  variant="small"
                  style={styles.link}
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL(part.slot === 'terms' ? termsUrl : privacyUrl)}
                  testID={`email-${part.slot}-link`}
                >
                  {t(part.slot === 'terms' ? 'auth.termsLink' : 'auth.privacyLink')}
                </AppText>
              ),
            )}
          </AppText>
        ) : (
          // No pages configured for this build (EXPO_PUBLIC_TERMS_URL / EXPO_PUBLIC_PRIVACY_URL): plain text, no dead links.
          <AppText variant="small" color="textMuted" align="center" style={styles.terms} testID="email-terms">
            {t('auth.terms')}
          </AppText>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  logoRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  logo: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brand: { marginLeft: spacing.sm, flexShrink: 1 },
  // Grows into the free space on tall screens; on a 360x640 dp phone with the keyboard open it gives way so the title,
  // the email field and "Davam et" stay above the keyboard.
  hero: { flex: 1, justifyContent: 'center', paddingVertical: spacing.xl, minHeight: 80 },
  lead: { marginTop: spacing.sm },
  features: { marginTop: spacing.xl, backgroundColor: colors.surfaceMuted, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  feature: { flexDirection: 'row', alignItems: 'center' },
  featureIcon: { width: 32, height: 32, borderRadius: radii.sm, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  featureText: { flex: 1, marginLeft: spacing.md },
  form: { paddingBottom: spacing.xl },
  title: { marginBottom: spacing.xxs },
  hint: { marginBottom: spacing.sm },
  terms: { marginTop: spacing.md },
  formError: { marginBottom: spacing.sm },
  link: { color: colors.text, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
});
