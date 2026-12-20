import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ProviderPublic } from '@tezfiks/shared';
import { AppText, Avatar, colors, radii, spacing, useT } from '@tezfiks/mobile';

/**
 * Board 02 B5 provider card: photo, full name in bold, "Santexnik • 348 sifariş", company, and the rating as a grey pill
 * "★ 4.9" on the right (never the phone).
 */
export function ProviderCard({ provider, right, testID = 'provider-card' }: { provider: ProviderPublic; right?: React.ReactNode; testID?: string }) {
  const { t } = useT();
  const name = `${provider.firstName} ${provider.lastName}`.trim();
  const trade = provider.trades[0];
  return (
    // TZ-012: one TalkBack stop with a readable sentence instead of "EM, Elvin Məmmədov, , , , , , 4.5".
    <View
      style={styles.row}
      accessible
      accessibilityLabel={[
        name,
        [trade, t('detail.jobs', { count: provider.completedCount })].filter(Boolean).join(', '),
        provider.company?.name,
        provider.ratingAvg !== null ? t('common:units.starLabel', { value: provider.ratingAvg.toFixed(1) }) : null,
      ]
        .filter(Boolean)
        .join(', ')}
      testID={testID}
    >
      <Avatar uri={provider.photo?.url} firstName={provider.firstName} lastName={provider.lastName} size={52} />
      <View style={styles.text}>
        <AppText variant="h3" testID={`${testID}-name`}>
          {name}
        </AppText>
        <AppText variant="small" color="textMuted">
          {[trade, t('detail.jobs', { count: provider.completedCount })].filter(Boolean).join(' • ')}
        </AppText>
        {provider.company ? (
          <AppText variant="caption" color="textMuted">
            {provider.company.name}
          </AppText>
        ) : null}
      </View>
      {provider.ratingAvg !== null ? (
        <View
          style={styles.rating}
          accessible
          accessibilityLabel={t('common:units.starLabel', { value: provider.ratingAvg.toFixed(1) })}
          testID={`${testID}-rating`}
        >
          <Ionicons name="star" size={12} color={colors.primary} />
          <AppText variant="small" style={styles.ratingText}>
            {provider.ratingAvg.toFixed(1)}
          </AppText>
        </View>
      ) : null}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1, marginHorizontal: spacing.md },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
  ratingText: { marginLeft: spacing.xxs, fontWeight: '700' },
});
