import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatMoney } from '@tezfiks/shared';
import { AppText, TextField, colors, radii, spacing, useT } from '@tezfiks/mobile';

export interface AmountValue {
  /** Selected preset (qəpik) or null when the custom field is used. */
  preset: number | null;
  custom: string;
}

export interface AmountPickerProps {
  presets: readonly number[];
  value: AmountValue;
  onChange: (v: AmountValue) => void;
  label: string;
  error?: string | null;
  /**
   * With a label, the free amount sits behind a last chip ("Digər", board C2 tip) and its field opens when that chip is
   * pressed; without one the field is always shown (wallet top-up).
   */
  otherLabel?: string;
  testID: string;
}

/** Preset amount chips ("2 ₼ | 5 ₼ | 10 ₼ | Digər") plus a free amount field (top-up, tip). */
export function AmountPicker({ presets, value, onChange, label, error, otherLabel, testID }: AmountPickerProps) {
  const { locale } = useT();
  const [otherOpen, setOtherOpen] = useState(false);
  const showCustom = !otherLabel || otherOpen || value.custom !== '';
  const otherSelected = !!otherLabel && value.preset === null && (otherOpen || value.custom !== '');
  return (
    <View testID={testID}>
      <View style={styles.chips}>
        {presets.map((p) => {
          const selected = value.preset === p;
          return (
            <Pressable
              key={p}
              onPress={() => {
                setOtherOpen(false);
                onChange({ preset: p, custom: '' });
              }}
              style={[styles.chip, selected ? styles.chipOn : null]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              testID={`${testID}-preset-${p}`}
            >
              <AppText variant="bodyStrong" color="text">
                {formatMoney(p, locale, { compact: true })}
              </AppText>
            </Pressable>
          );
        })}
        {otherLabel ? (
          <Pressable
            onPress={() => {
              setOtherOpen(true);
              if (value.preset !== null) onChange({ preset: null, custom: '' });
            }}
            style={[styles.chip, otherSelected ? styles.chipOn : null]}
            accessibilityRole="button"
            accessibilityState={{ selected: otherSelected }}
            testID={`${testID}-other`}
          >
            <AppText variant="bodyStrong" color="text">
              {otherLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {showCustom ? (
        <TextField
          label={label}
          value={value.custom}
          onChangeText={(text) => onChange({ preset: null, custom: text.replace(/[^\d.,]/g, '') })}
          keyboardType="decimal-pad"
          maxLength={9}
          autoFocus={!!otherLabel && otherOpen && value.custom === ''}
          error={error}
          testID={`${testID}-custom`}
        />
      ) : error ? (
        <AppText variant="caption" color="danger" style={styles.error} testID={`${testID}-error`}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  // Equal boxes, 48 dp tall, outlined r12; the selected one gets a black border on a soft grey fill.
  chip: {
    flexGrow: 1,
    flexBasis: 0,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  error: { marginBottom: spacing.sm },
});
