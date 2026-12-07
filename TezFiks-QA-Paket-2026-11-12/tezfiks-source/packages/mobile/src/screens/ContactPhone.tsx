import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '@tezfiks/shared';
import { errorCodeOf, errorMessage } from '../errors';
import { azDigitsToE164, sanitizeAzPhoneDigits } from '../format';
import { useT } from '../i18n';
import { useAuth, useRuntime } from '../runtime';
import { spacing } from '../theme/tokens';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { PhoneInput } from '../ui/PhoneInput';
import { AppText } from '../ui/Text';
import { useToast } from '../ui/Toast';

/**
 * The optional contact number (login is by email since 2026-12-07). It is not verified; the other side sees it only once
 * the handyman is close (spec 4.4), and without it both sides use the in-app chat.
 */

/** National digits of a stored E.164 number for the +994 field ("" when there is none). */
export function phoneDigitsOf(phone: string | null | undefined): string {
  return phone ? sanitizeAzPhoneDigits(phone) : '';
}

export type ContactPhoneValue = { ok: true; phone: string | null } | { ok: false };

/** The number from the field: empty = no number (null), a valid mobile = E.164, anything else is invalid. */
export function contactPhoneValue(digits: string): ContactPhoneValue {
  if (!digits) return { ok: true, phone: null };
  const e164 = azDigitsToE164(digits);
  return e164 ? { ok: true, phone: e164 } : { ok: false };
}

/** Field error for a failed PATCH /me about the number (PHONE_TAKEN / PHONE_INVALID); null for any other error. */
export function phoneErrorOf(t: (key: string) => string, err: unknown): string | null {
  const code = errorCodeOf(err);
  return code === 'PHONE_TAKEN' || code === 'PHONE_INVALID' ? errorMessage(t, err) : null;
}

export interface OptionalPhoneFieldProps {
  /** National digits shown after +994. */
  value: string;
  onChange: (digits: string) => void;
  error?: string | null;
  testID?: string;
}

/** "Telefon nömrəsi (istəyə bağlı)", why it helps, and the +994 field. */
export function OptionalPhoneField({ value, onChange, error, testID = 'profile-phone' }: OptionalPhoneFieldProps) {
  const { t } = useT();
  return (
    <View>
      <AppText variant="bodyStrong" style={styles.label}>
        {t('common:contactPhone.label')}
      </AppText>
      <AppText variant="small" color="textMuted" style={styles.hint} testID={`${testID}-hint`}>
        {t('common:contactPhone.hint')}
      </AppText>
      <PhoneInput value={value} onChange={(d) => onChange(d)} error={error} accessibilityLabel={t('common:contactPhone.label')} testID={testID} />
    </View>
  );
}

export interface PhoneEditSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Add, change or remove the contact number (PATCH /me { phone }). */
export function PhoneEditSheet({ visible, onClose }: PhoneEditSheetProps) {
  const { t } = useT();
  const runtime = useRuntime();
  const toast = useToast();
  const current = useAuth((s) => s.me?.phone ?? null);
  const [digits, setDigits] = useState(() => phoneDigitsOf(current));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);

  // Every opening starts from the stored number.
  useEffect(() => {
    if (!visible) return;
    setDigits(phoneDigitsOf(current));
    setError(null);
  }, [visible, current]);

  const send = async (phone: string | null, kind: 'save' | 'remove') => {
    setBusy(kind);
    setError(null);
    try {
      const updated = await runtime.api.call(api.me.update, { body: { phone } });
      runtime.auth.getState().setMe(updated);
      toast.show(t(phone ? 'common:contactPhone.saved' : 'common:contactPhone.removed'), { kind: 'success' });
      onClose();
    } catch (err) {
      setError(phoneErrorOf(t, err) ?? errorMessage(t, err));
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    const v = contactPhoneValue(digits);
    if (!v.ok) {
      setError(t('common:errors.PHONE_INVALID'));
      return;
    }
    if (v.phone === current) {
      onClose();
      return;
    }
    void send(v.phone, v.phone ? 'save' : 'remove');
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title={t('common:fields.phone')} testID="phone-edit-sheet">
      <AppText variant="small" color="textMuted" style={styles.hint}>
        {t('common:contactPhone.hint')}
      </AppText>
      <PhoneInput
        value={digits}
        onChange={(d) => {
          setDigits(d);
          if (error) setError(null);
        }}
        error={error}
        onSubmitEditing={save}
        accessibilityLabel={t('common:fields.phone')}
        testID="phone-edit-input"
      />
      <Button title={t('common:actions.save')} onPress={save} loading={busy === 'save'} disabled={busy !== null} testID="phone-edit-save" />
      {current ? (
        <Button
          variant="dangerText"
          title={t('common:contactPhone.remove')}
          onPress={() => void send(null, 'remove')}
          loading={busy === 'remove'}
          disabled={busy !== null}
          style={styles.remove}
          testID="phone-edit-remove"
        />
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: spacing.xxs },
  hint: { marginBottom: spacing.sm },
  remove: { marginTop: spacing.sm },
});
