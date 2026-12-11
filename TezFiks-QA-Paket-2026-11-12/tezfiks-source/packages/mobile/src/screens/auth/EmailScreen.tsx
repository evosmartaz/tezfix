import React, { Fragment, useState, type ComponentProps } from 'react';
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
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { LanguagePicker } from '../../ui/LanguagePicker';
import { Screen } from '../../ui/Screen';
import { AppText } from '../../ui/Text';
import { TextField } from '../../ui/TextField';

/** The three promises on the login screen (`auth.feature1..3` of the app's namespace). */
export type EmailFeatureKey = 'feature1' | 'feature2' | 'feature3';

export interface EmailScreenProps {
  /** Called after the code was requested; navigate to the OTP screen. */
  onCodeSent: () => void;
  /** Brand name next to the logo; defaults to the app name from the app namespace. */
  brand?: string;
  /**
   * Per-promise override, for texts that depend on the server's public config (cash-only launch, zero platform fee):
   * another key of the app's `auth` namespace (e.g. `feature3Cash`) replaces the text, `null` leaves the promise out.
   * A promise that is not named keeps its default text.
   */
  features?: Partial<Record<EmailFeatureKey, string | null>>;
  /** Per-promise icon, for an app whose promises say something else than the defaults picture (QA TZ-006). */
  featureIcons?: Partial<Record<EmailFeatureKey, IconName>>;
}

type IconName = ComponentProps<typeof Ionicons>['name'];

const FEATURES: { key: EmailFeatureKey; icon: IconName }[] = [
  { key: 'feature1', icon: 'shield-checkmark-outline' },
  { key: 'feature2', icon: 'time-outline' },
  { key: 'feature3', icon: 'wallet-outline' },
];

/** Answers that say nothing about the typed address: the login service is missing or broken on the server. */
const SERVICE_ERRORS = new Set(['NOT_FOUND', 'INTERNAL']);

/**
 * Login (board A1 layout, App UI.02): logo, Display headline, three promises on a grey card, then the "E-poçt" field,
 * "Davam et" and the terms with underlined links (UX-C14). The 6-digit code is emailed (POST /auth/email/request).
 */
export function EmailScreen({ onCodeSent, brand, features, featureIcons }: EmailScreenProps) {
  const { t, locale } = useT();
  const runtime = useRuntime();
  const { termsUrl, privacyUrl } = getExtra();
  // Back from the OTP screen ("E-poçtu dəyiş"): the address typed before stays in the field.
  const [email, setEmail] = useState(() => otpFlowStore.getState().challenge?.email ?? '');
  /** About the typed address: shown under the field. */
  const [error, setError] = useState<string | null>(null);
  /** Not about the address (the login service itself failed): shown as a notice above the field. */
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const normalized = normalizeEmail(email);

  const submit = async () => {
    if (loading || !email.trim()) return;
    setServiceError(null);
    if (!normalized) {
      // QA TZ-005: "Davam et" stays active and says what is wrong, instead of being greyed out without a reason.
      setError(t('common:errors.EMAIL_INVALID'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await runtime.api.call(api.auth.emailOtpRequest, { body: { email: normalized, app: runtime.app, locale } });
      otpFlowStore.getState().setChallenge(res);
      onCodeSent();
    } catch (err) {
      // QA TZ-002: a server without the email login answers 404; "Tapılmadı" under the field reads as "address not found".
      if (SERVICE_ERRORS.has(errorCodeOf(err))) setServiceError(t('common:login.unavailable'));
      else setError(errorMessage(t, err));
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
          {FEATURES.map((f) => {
            const override = features?.[f.key];
            if (override === null) return null;
            return (
              <View key={f.key} style={styles.feature} testID={`email-${f.key}`}>
                <View style={styles.featureIcon}>
                  <Ionicons name={featureIcons?.[f.key] ?? f.icon} size={18} color={colors.text} testID={`email-${f.key}-icon`} />
                </View>
                <AppText variant="bodyStrong" style={styles.featureText}>
                  {t(`auth.${override ?? f.key}`)}
                </AppText>
              </View>
            );
          })}
        </View>
      </View>
      <View style={styles.form}>
        <AppText variant="bodyStrong" style={styles.title}>
          {t('common:fields.email')}
        </AppText>
        <AppText variant="small" color="textMuted" style={styles.hint} testID="email-hint">
          {t('common:login.codeViaEmail')}
        </AppText>
        {serviceError ? <Banner tone="danger" icon="cloud-offline-outline" message={serviceError} testID="email-service-error" /> : null}
        <TextField
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (error) setError(null);
            if (serviceError) setServiceError(null);
          }}
          error={error}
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
        <Button title={t('common:actions.continue')} onPress={() => void submit()} disabled={!email.trim()} loading={loading} testID="email-continue" />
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
  link: { color: colors.text, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
});
