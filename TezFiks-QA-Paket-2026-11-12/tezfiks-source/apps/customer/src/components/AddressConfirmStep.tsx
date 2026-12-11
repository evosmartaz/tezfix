import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Banner, Header, colors, spacing, useT } from '@tezfiks/mobile';
import { coordinatesText } from '../lib/address';

export interface AddressConfirmStepProps {
  lat: number;
  lng: number;
  onBack: () => void;
}

/**
 * Board B3a "Ünvanı təsdiqləyin" (UX-C02): the geocoder found no street for the pin, so the customer checks the picked
 * point and confirms it as the address. Nothing is typed here (2026-12-11: the street, apartment and floor fields were
 * removed); the point is shown as a small reference line. The picker's own map stays above this step and its button
 * confirms it.
 */
export function AddressConfirmStep({ lat, lng, onBack }: AddressConfirmStepProps) {
  const { t } = useT();
  return (
    <View testID="address-street-step">
      <Header title={t('address.confirmTitle')} onBack={onBack} />
      <Banner tone="warning" icon="warning-outline" message={t('address.streetNotFoundInfo')} testID="address-street-info" />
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
  pinRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  pinText: { marginLeft: spacing.xs, flexShrink: 1 },
});
