import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText, colors, fonts, useT } from '@tezfiks/mobile';
import { useUnreadCount } from '../data/queries';
import { badgeText } from '../lib/notifications';

/**
 * Bell with the unread count (GET /notifications/unread-count, refreshed by `notification:new`). The bell itself is a
 * 48×48 touch target (UX-C09) and the "9+" badge grows with its text instead of being clipped (UX-C10).
 */
export function NotificationBell({ dark, style, testID = 'notification-bell' }: { dark?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { t } = useT();
  const unread = useUnreadCount();
  const badge = badgeText(unread.data);
  return (
    <Pressable
      onPress={() => router.push('/notifications' as never)}
      style={[styles.button, style]}
      accessibilityRole="button"
      accessibilityLabel={t('notifications.title')}
      testID={testID}
    >
      <Ionicons name="notifications-outline" size={24} color={dark ? colors.textInverse : colors.text} />
      {badge ? (
        <View style={styles.badge} testID={`${testID}-badge`}>
          <AppText variant="caption" color="textInverse" style={styles.badgeText}>
            {badge}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    minHeight: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 2,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontFamily: fonts.bold },
});
