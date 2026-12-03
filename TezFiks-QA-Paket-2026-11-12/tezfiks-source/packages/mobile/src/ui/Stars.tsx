import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '../i18n';
import { colors, spacing } from '../theme/tokens';
import { AppText } from './Text';

export interface StarsProps {
  /** 0..5; halves are shown for display values (4.5). */
  value: number;
  /** Makes the stars tappable (rating screens, board 02 C2). */
  onChange?: (value: number) => void;
  size?: number;
  /** Shows the numeric value after the stars ("4.9"). */
  showValue?: boolean;
  testID?: string;
}

export function starIcons(value: number): Array<'star' | 'star-half' | 'star-outline'> {
  const v = Math.max(0, Math.min(5, value));
  return Array.from({ length: 5 }, (_, i) => {
    if (v >= i + 1) return 'star';
    if (v >= i + 0.5) return 'star-half';
    return 'star-outline';
  });
}

export function Stars({ value, onChange, size = 20, showValue, testID = 'stars' }: StarsProps) {
  const { t } = useT();
  const icons = starIcons(value);
  return (
    <View
      style={styles.row}
      testID={testID}
      accessibilityRole={onChange ? 'radiogroup' : 'text'}
      accessibilityValue={onChange ? undefined : { min: 0, max: 5, now: value }}
    >
      {icons.map((name, i) => {
        // App UI.02 C2: an empty star is a solid light-grey star, not an outline.
        const empty = name === 'star-outline';
        const star = <Ionicons name={empty ? 'star' : name} size={size} color={empty ? colors.border : colors.star} testID={`${testID}-icon-${i + 1}`} />;
        // Every tappable star is its own labelled 48 dp control ("4 ulduz", UX-C12).
        return onChange ? (
          <Pressable
            key={i}
            onPress={() => onChange(i + 1)}
            testID={`${testID}-${i + 1}`}
            style={styles.tapTarget}
            accessibilityRole="radio"
            accessibilityLabel={t('common:units.starLabel', { value: i + 1 })}
            accessibilityState={{ checked: Math.round(value) === i + 1 }}
          >
            {star}
          </Pressable>
        ) : (
          <View key={i} style={styles.gapSmall}>
            {star}
          </View>
        );
      })}
      {showValue ? (
        <AppText variant="small" color="textMuted" style={styles.value}>
          {value.toFixed(1)}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  tapTarget: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  gapSmall: { marginRight: 2 },
  value: { marginLeft: spacing.xs },
});
