import React, { useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, formatPhone } from '@tezfiks/shared';
import {
  AppText,
  BottomSheet,
  Button,
  Card,
  LanguagePicker,
  Screen,
  TextField,
  colors,
  errorMessage,
  radii,
  spacing,
  useAuth,
  useRuntime,
  useT,
  useToast,
} from '@tezfiks/mobile';
import { useCustomerAccount, usePublicConfig, useUnreadCount } from '../../data/queries';
import { badgeText } from '../../lib/notifications';
import { deleteConfirmMatches } from '../../lib/profile';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Board 02 E1 "Profil": avatar (grey rounded square), name, login email and the optional phone; one menu card (personal details, account type / company,
 * addresses, notifications, business orders, claims, language, help) and a second card with logout and delete account.
 */
export default function CustomerProfile() {
  const { t, locale } = useT();
  const runtime = useRuntime();
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const account = useCustomerAccount();
  const config = usePublicConfig();
  const unread = useUnreadCount();
  const [loggingOut, setLoggingOut] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const acc = account.data;

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await runtime.auth.getState().logout();
    setLoggingOut(false);
  };

  const deleteAccount = async () => {
    if (!deleteConfirmMatches(confirmText, t('profile.deleteWord'))) return;
    setDeleting(true);
    try {
      await runtime.api.call(api.me.deleteAccount);
      setDeleteOpen(false);
      toast.show(t('profile.deleted'), { kind: 'success' });
      await runtime.auth.getState().logout({ remote: false });
    } catch (err) {
      toast.show(errorMessage(t, err), { kind: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const go = (href: Href) => () => router.push(href);
  const unreadBadge = badgeText(unread.data);
  const name = [me?.firstName, me?.lastName].filter(Boolean).join(' ');
  const supportPhone = config.data?.supportPhone ?? null;

  return (
    <Screen scroll edges={['top']} testID="profile-tab-screen">
      {/* Board E1 header: avatar in a grey rounded square, the name as H1 and the phone under it. */}
      <Pressable
        onPress={go('/profile/edit' as Href)}
        accessibilityRole="button"
        accessibilityHint={t('profile.editTitle')}
        style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
        testID="account-summary"
      >
        <SquareAvatar uri={me?.photo?.url} firstName={me?.firstName} lastName={me?.lastName} />
        <View style={styles.summaryText}>
          <AppText variant="h1" numberOfLines={2}>
            {name}
          </AppText>
          {me?.email ? (
            <AppText variant="body" color="textMuted" numberOfLines={1} testID="profile-email">
              {me.email}
            </AppText>
          ) : null}
          {me?.phone ? (
            <AppText variant="body" color="textMuted" testID="profile-phone-text">
              {formatPhone(me.phone, 'international')}
            </AppText>
          ) : null}
          {acc && acc.ratingAvg !== null ? (
            <AppText variant="small" color="textMuted" testID="profile-rating">
              {`★ ${acc.ratingAvg.toFixed(1)}`}
            </AppText>
          ) : null}
        </View>
      </Pressable>

      <Card style={styles.menu}>
        <MenuRow icon="person-outline" title={t('profile.personal')} onPress={go('/profile/edit' as Href)} testID="profile-personal" />
        <MenuRow
          icon={acc?.type === 'COMPANY' ? 'business-outline' : 'id-card-outline'}
          title={t(`common:customerType.${acc?.type ?? me?.customer?.type ?? 'INDIVIDUAL'}`)}
          subtitle={
            acc?.type === 'COMPANY'
              ? [acc.companyName, acc.voen ? `${t('common:fields.voen')}: ${acc.voen}` : null].filter(Boolean).join(' · ')
              : t('account.individualHint')
          }
          onPress={go('/profile/company' as Href)}
          testID="profile-company"
        />
        <MenuRow icon="location-outline" title={t('profile.addresses')} onPress={go('/addresses' as Href)} testID="profile-addresses" />
        <MenuRow
          icon="notifications-outline"
          title={t('notifications.title')}
          onPress={go('/notifications' as Href)}
          right={
            unreadBadge ? (
              <View style={styles.badge} testID="profile-unread">
                <AppText variant="caption" color="textInverse">
                  {unreadBadge}
                </AppText>
              </View>
            ) : undefined
          }
          testID="profile-notifications"
        />
        <MenuRow icon="briefcase-outline" title={t('profile.projects')} onPress={go('/projects' as Href)} testID="profile-projects" />
        <MenuRow icon="shield-checkmark-outline" title={t('cases.title')} onPress={go('/cases' as Href)} testID="profile-cases" />
        <MenuRow
          icon="language-outline"
          title={t('auth.language')}
          value={t(`common:languages.${locale}`)}
          onPress={() => setLanguageOpen(true)}
          divider={!!supportPhone}
          testID="profile-language"
        />
        {supportPhone ? (
          <MenuRow
            icon="help-circle-outline"
            title={t('profile.help')}
            subtitle={t('profile.support', { phone: supportPhone })}
            onPress={() => void Linking.openURL(`tel:${supportPhone.replace(/[^\d+]/g, '')}`).catch(() => undefined)}
            divider={false}
            testID="profile-support"
          />
        ) : null}
      </Card>

      <Card style={styles.menu}>
        <MenuRow
          icon="log-out-outline"
          title={t('common:actions.logout')}
          onPress={() => void logout()}
          busy={loggingOut}
          chevron={false}
          testID="logout"
        />
        <MenuRow
          icon="trash-outline"
          title={t('profile.deleteAccount')}
          danger
          chevron={false}
          divider={false}
          onPress={() => {
            setConfirmText('');
            setDeleteOpen(true);
          }}
          testID="profile-delete"
        />
      </Card>

      <BottomSheet visible={languageOpen} onClose={() => setLanguageOpen(false)} title={t('auth.language')} testID="profile-language-sheet">
        <LanguagePicker mode="full" />
      </BottomSheet>

      <BottomSheet visible={deleteOpen} onClose={() => setDeleteOpen(false)} title={t('profile.deleteTitle')} testID="profile-delete-sheet">
        <AppText variant="body" style={styles.section}>
          {t('profile.deleteText')}
        </AppText>
        <TextField label={t('profile.deleteConfirmLabel', { word: t('profile.deleteWord') })} value={confirmText} onChangeText={setConfirmText} autoCapitalize="characters" testID="profile-delete-input" />
        <Button
          variant="danger"
          title={t('profile.deleteConfirm')}
          onPress={() => void deleteAccount()}
          disabled={!deleteConfirmMatches(confirmText, t('profile.deleteWord'))}
          loading={deleting}
          testID="profile-delete-confirm"
        />
      </BottomSheet>
    </Screen>
  );
}

/** 64 dp avatar in a grey rounded square (board E1); initials when there is no photo. */
function SquareAvatar({ uri, firstName, lastName }: { uri?: string | null; firstName?: string | null; lastName?: string | null }) {
  const initials = [firstName, lastName]
    .map((s) => (s ?? '').trim().charAt(0))
    .join('')
    .toLocaleUpperCase();
  return (
    <View style={styles.avatar}>
      {uri ? (
        <Image source={{ uri }} style={styles.avatarImage} accessibilityIgnoresInvertColors />
      ) : initials ? (
        <AppText variant="h2">{initials}</AppText>
      ) : (
        <Ionicons name="person-outline" size={28} color={colors.primary} />
      )}
    </View>
  );
}

/** Menu row of board E1: icon, bold label, optional value / badge, chevron; inset divider under it. At least 56 dp tall. */
function MenuRow({
  icon,
  title,
  subtitle,
  value,
  right,
  onPress,
  danger,
  busy,
  chevron = true,
  divider = true,
  testID,
}: {
  icon: IconName;
  title: string;
  subtitle?: string | null;
  value?: string;
  right?: React.ReactNode;
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
  chevron?: boolean;
  divider?: boolean;
  testID: string;
}) {
  const tint = danger ? colors.danger : colors.primary;
  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      accessibilityRole="button"
      // TZ-012: an explicit label, otherwise TalkBack reads the icon glyph as an empty part (", Şəxsi məlumatlar, ").
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      accessibilityState={{ busy: !!busy }}
      style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
      testID={testID}
    >
      <Ionicons name={icon} size={22} color={tint} />
      <View style={[styles.menuBody, divider && styles.menuDivider]}>
        <View style={styles.menuText}>
          <AppText variant="bodyStrong" color={danger ? 'danger' : 'text'} numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="small" color="textMuted" numberOfLines={2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {value ? (
          <AppText variant="small" color="textMuted" style={styles.menuValue}>
            {value}
          </AppText>
        ) : null}
        {right ? <View style={styles.menuValue}>{right}</View> : null}
        {busy ? <ActivityIndicator color={tint} style={styles.menuValue} /> : null}
        {chevron ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.xl },
  summaryText: { flex: 1, marginLeft: spacing.lg },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  menu: { marginBottom: spacing.md, paddingVertical: 0 },
  menuRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  menuBody: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginLeft: spacing.md, paddingVertical: spacing.md },
  menuDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  menuText: { flex: 1 },
  menuValue: { marginLeft: spacing.sm, marginRight: spacing.xs },
  pressed: { opacity: 0.7 },
  section: { marginTop: spacing.md, marginBottom: spacing.sm },
  // UX-C10: grows with "9+" (minHeight, not a fixed height).
  badge: { minWidth: 20, minHeight: 20, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, paddingVertical: 2 },
});
