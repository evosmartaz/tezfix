import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Banner, Header, TextField, colors, spacing, useT } from '@tezfiks/mobile';
import { ADDRESS_MAX, coordinatesText } from '../lib/address';

export interface AddressConfirmStepProps {
  lat: number;
  lng: number;
  street: string;
  onStreetChange: (v: string) => void;
  error: string | null;
  onBack: () => void;
}

/**
 * Board B3a "Ünvanı təsdiqləyin" (UX-C02): the geocoder found no street for the pin, so instead of the coordinates the
 * customer types the street and building (required). No flat/floor fields (DT-01). The picked point is shown
 * as a small reference line only. The picker's own map stays above this step and its button confirms it.
 */
export function AddressConfirmStep({
  lat,
  lng,
  street,
  onStreetChange,
  error,
  onBack,
}: AddressConfirmStepProps) {
  const { t } = useT();
  return (
    <View testID="address-street-step">
      <Header title={t('address.confirmTitle')} onBack={onBack} />
      <Banner tone="warning" icon="warning-outline" message={t('address.streetNotFoundInfo')} testID="address-street-info" />
      <TextField
        label={t('address.streetLabel')}
        placeholder={t('address.streetPlaceholder')}
        value={street}
        onChangeText={onStreetChange}
        maxLength={ADDRESS_MAX.street}
        error={error}
        testID="address-street-input"
      />
      <View style={styles.pinRow}>
        <Ionicons name="location-outline" size={16} color={colors.textMuted} />
        <AppText variant="small" color="textMuted" style={styles.pinText} testID="address-street-coords">
          {t('address.pinPoint', { coords: coordinatesText(lat, lng) })}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pinRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  pinText: { marginLeft: spacing.xs, flexShrink: 1 },
});
