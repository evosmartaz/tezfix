import React, { type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, shadows, spacing } from '../theme/tokens';
import { AppText } from './Text';
import { ModalToastHost } from './Toast';

export interface BottomSheetProps {
  visible: boolean;
  onClose?: () => void;
  title?: string;
  children: ReactNode;
  /** Prevents closing by tapping the backdrop (offer modal: the user must accept or decline). */
  dismissable?: boolean;
  testID?: string;
}

/**
 * Bottom sheet style modal (board 03 incoming offer, pickers, confirmations). The modal covers the root toast host, so
 * the sheet draws the toasts itself while it is open (an action that fails inside the sheet shows its error above it).
 */
export function BottomSheet({ visible, onClose, title, children, dismissable = true, testID = 'bottom-sheet' }: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  // Android "back" while typing in the sheet must only hide the keyboard; closing the sheet threw away the typed
  // address or cancel reason (TZ-007). A second "back" closes the sheet as before.
  const handleBack = () => {
    if (Keyboard.isVisible()) {
      Keyboard.dismiss();
      return;
    }
    onClose?.();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={dismissable ? handleBack : undefined} statusBarTranslucent>
      {/* Edge-to-edge Android (Expo SDK 58) no longer resizes the window for the keyboard, so a sheet with a text field
          (phone, address, top-up amount) lifts itself above it, like Screen does. */}
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop} testID={testID}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismissable ? onClose : undefined} accessible={false} testID={`${testID}-backdrop`} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={styles.handle} />
            {title ? (
              <AppText variant="h2" style={styles.title}>
                {title}
              </AppText>
            ) : null}
            {children}
          </View>
          {/* Unmounted as soon as the sheet starts closing, so a success toast goes straight to the root host. */}
          {visible ? <ModalToastHost /> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    ...shadows.sheet,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: spacing.md },
  title: { marginBottom: spacing.md },
});
