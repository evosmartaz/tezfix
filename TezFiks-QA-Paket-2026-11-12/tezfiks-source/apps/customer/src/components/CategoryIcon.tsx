import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radii } from '@tezfiks/mobile';
import { categoryIcon } from '../lib/categories';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** MaterialCommunityIcons glyph for `category.icon` with a fallback for unknown names, in a grey rounded square (board B1). */
export function CategoryIcon({ icon, size = 22, boxed = true, testID }: { icon: string | null | undefined; size?: number; boxed?: boolean; testID?: string }) {
  const glyphs = (MaterialCommunityIcons as unknown as { glyphMap?: Record<string, unknown> }).glyphMap;
  const name = categoryIcon(icon, glyphs) as IconName;
  const glyph = <MaterialCommunityIcons name={name} size={size} color={colors.primary} testID={testID} />;
  if (!boxed) return glyph;
  return <View style={[styles.box, { width: size * 1.8, height: size * 1.8 }]}>{glyph}</View>;
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
});
