import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { AppText, Button, spacing, useT } from '@tezfiks/mobile';
import { usePublicConfig } from '../hooks/queries';

/** WhatsApp chat link for a support number ("+994 50 123 45 67" → https://wa.me/994501234567); null without digits. */
export function whatsAppUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}` : null;
}

/** Opens a link; a device without a handler (no WhatsApp, no dialer) is ignored. */
function openLink(url: string): void {
  try {
    void Promise.resolve(Linking.openURL(url)).catch(() => undefined);
  } catch {
    // no handler
  }
}

/**
 * "Dəstəyə yaz" (WhatsApp) / "Zəng et" (tel:) for a pending or blocked pro (UX-P10), with the prompt above them and the
 * support hours below. The number comes from GET /config/public `supportPhone`; without it nothing is rendered.
 */
export function SupportActions({ kind, testID = 'support-actions' }: { kind: 'pending' | 'blocked'; testID?: string }) {
  const { t } = useT();
  const config = usePublicConfig();
  const phone = config.data?.supportPhone?.trim() || null;
  const chat = whatsAppUrl(phone);
  // "Dəstək 09:00–21:00" under the buttons (SUPPORT_HOURS on the server); nothing when it is not set.
  const hours = config.data?.supportHours ?? null;
  if (!phone || !chat) return null;
  return (
    <View style={styles.box} testID={testID}>
      <AppText variant="small" color="textMuted" align="center">
        {t(kind === 'blocked' ? 'verification.support.blockedPrompt' : 'verification.support.pendingPrompt')}
      </AppText>
      <View style={styles.row}>
        <Button
          variant={kind === 'blocked' ? 'primary' : 'secondary'}
          title={t('verification.support.write')}
          onPress={() => openLink(chat)}
          fullWidth={false}
          style={styles.action}
          testID={`${testID}-write`}
        />
        <Button
          variant="outline"
          title={t('verification.support.call')}
          onPress={() => openLink(`tel:${phone}`)}
          fullWidth={false}
          style={styles.action}
          testID={`${testID}-call`}
        />
      </View>
      {hours ? (
        <AppText variant="caption" color="textMuted" align="center" style={styles.hours} testID={`${testID}-hours`}>
          {t('verification.support.hours', { from: hours.from, to: hours.to })}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.lg },
  row: { flexDirection: 'row', marginTop: spacing.sm, gap: spacing.sm },
  action: { flex: 1 },
  hours: { marginTop: spacing.sm },
});
