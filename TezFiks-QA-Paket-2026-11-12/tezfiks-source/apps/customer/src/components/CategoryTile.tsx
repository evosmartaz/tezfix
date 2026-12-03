import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { Category } from '@tezfiks/shared';
import { AppText, colors, radii, shadows, spacing, typography } from '@tezfiks/mobile';
import { CategoryIcon } from './CategoryIcon';

/**
 * Home grid tile (board B1: icon in a grey square top-left, bold service name at the bottom). The name always reserves two
 * lines, so every tile has the same height whether its name wraps ("Təkər / Vulkanizasiya") or not (design note "kartlar
 * eyni hündürlükdə"). `compact` is the "Bütün kateqoriyalar" chip (board B2): a white text-only box, at least 52 dp tall.
 */
export function CategoryTile({ category, onPress, compact }: { category: Category; onPress: (c: Category) => void; compact?: boolean }) {
  return (
    <Pressable
      onPress={() => onPress(category)}
      accessibilityRole="button"
      accessibilityLabel={category.name}
      style={({ pressed }) => [styles.tile, compact && styles.compact, pressed && styles.pressed]}
      testID={`category-tile-${category.slug}`}
    >
      {compact ? null : <CategoryIcon icon={category.icon} size={22} />}
      <AppText
        variant={compact ? 'body' : 'bodyStrong'}
        numberOfLines={2}
        style={[styles.label, compact && styles.labelCompact]}
        testID={`category-tile-${category.slug}-name`}
      >
        {category.name}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minHeight: 112,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    justifyContent: 'space-between',
    ...shadows.card,
  },
  compact: { minHeight: 52, borderRadius: radii.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, justifyContent: 'center' },
  label: { marginTop: spacing.md, minHeight: typography.bodyStrong.lineHeight * 2, textAlignVertical: 'bottom' },
  labelCompact: { marginTop: 0, minHeight: 0 },
  pressed: { opacity: 0.8 },
});
