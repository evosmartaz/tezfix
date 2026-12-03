import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, type GeoAddress, type SavedAddress } from '@tezfiks/shared';
import { AppText, Button, TextField, colors, newIdempotencyKey, spacing, useApi, useT } from '@tezfiks/mobile';

/** Shorter queries do not search (the API needs at least 2 characters). */
export const ADDRESS_SEARCH_MIN_CHARS = 2;
/** Suggestions are asked for once typing pauses. */
export const ADDRESS_SEARCH_DEBOUNCE_MS = 300;

interface Suggestion {
  placeId: string;
  primary: string;
  secondary: string | null;
}

/** idle: query too short; unavailable: the server has no address search right now (no maps key or provider down). */
type SearchStatus = 'idle' | 'loading' | 'done' | 'unavailable' | 'error';

export interface AddressSearchProps {
  /** Suggestions are biased around this point (the current pin); without it the API biases to Baku. */
  bias: { lat: number; lng: number } | null;
  saved: SavedAddress[];
  /** A suggestion was resolved to coordinates and an address. */
  onPickPlace: (geo: GeoAddress) => void;
  onPickSaved: (address: SavedAddress) => void;
  /** Back to the map: the back arrow, Android back or "Xəritədə seçin". */
  onClose: () => void;
}

/**
 * Full-screen address search of the address picker (ride-hailing style): typing lists place suggestions and picking one
 * moves the pin there. With an empty query it lists the saved addresses. One Places session token covers the typing and
 * the final place lookup, so Google bills the whole search as one session.
 */
export function AddressSearch({ bias, saved, onPickPlace, onPickSaved, onClose }: AddressSearchProps) {
  const { t } = useT();
  const client = useApi();
  const clientRef = useRef(client);
  clientRef.current = client;
  const biasRef = useRef(bias);
  biasRef.current = bias;
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [resolving, setResolving] = useState<string | null>(null);
  const [placeFailed, setPlaceFailed] = useState(false);
  const session = useRef(newIdempotencyKey());
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const my = ++seq.current;
    setPlaceFailed(false);
    if (q.length < ADDRESS_SEARCH_MIN_CHARS) {
      setItems([]);
      setStatus('idle');
      return;
    }
    setStatus('loading');
    const timer = setTimeout(() => {
      const b = biasRef.current;
      clientRef.current
        .call(api.geo.autocomplete, { query: { q, sessionToken: session.current, ...(b ? { lat: b.lat, lng: b.lng } : {}) } })
        .then((r) => {
          if (my !== seq.current) return;
          setItems(r.items);
          setStatus(r.source === 'fallback' ? 'unavailable' : 'done');
        })
        .catch(() => {
          if (my !== seq.current) return;
          setItems([]);
          setStatus('error');
        });
    }, ADDRESS_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, attempt]);

  const pick = (s: Suggestion) => {
    if (resolving) return;
    setResolving(s.placeId);
    setPlaceFailed(false);
    clientRef.current
      .call(api.geo.place, { params: { placeId: s.placeId }, query: { sessionToken: session.current } })
      .then((geo) => {
        // The place lookup ends the Places session; a later search starts a new one.
        session.current = newIdempotencyKey();
        onPickPlace(geo);
      })
      .catch(() => setPlaceFailed(true))
      .finally(() => setResolving(null));
  };

  const showItems = (status === 'done' || status === 'loading') && items.length > 0;

  return (
    <View style={styles.root} testID="address-search">
      <View style={styles.top}>
        <Pressable
          onPress={onClose}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.back')}
          style={styles.back}
          testID="address-search-back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.flex}>
          <TextField
            value={query}
            onChangeText={setQuery}
            placeholder={t('address.searchPlaceholder')}
            accessibilityLabel={t('address.searchOpen')}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            maxLength={120}
            left={<Ionicons name="search" size={18} color={colors.textMuted} />}
            right={
              query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('address.searchClear')}
                  testID="address-search-clear"
                >
                  <Ionicons name="close-circle" size={20} color={colors.textMuted} />
                </Pressable>
              ) : undefined
            }
            testID="address-search-input"
          />
        </View>
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {status === 'idle' && saved.length ? (
          <>
            <AppText variant="caption" color="textMuted" style={styles.section}>
              {t('address.saved')}
            </AppText>
            {saved.map((a) => (
              <ResultRow
                key={a.id}
                icon={a.isSite ? 'business-outline' : 'bookmark-outline'}
                primary={a.label || a.formatted}
                secondary={a.label ? a.formatted : null}
                onPress={() => onPickSaved(a)}
                testID={`address-search-saved-${a.id}`}
              />
            ))}
          </>
        ) : null}
        {status === 'loading' ? (
          <View style={styles.message} testID="address-search-loading">
            <ActivityIndicator color={colors.primary} />
            <AppText variant="small" color="textMuted">
              {t('address.searching')}
            </AppText>
          </View>
        ) : null}
        {showItems
          ? items.map((s) => (
              <ResultRow
                key={s.placeId}
                icon="location-outline"
                primary={s.primary}
                secondary={s.secondary}
                busy={resolving === s.placeId}
                disabled={!!resolving}
                onPress={() => pick(s)}
                testID={`address-search-item-${s.placeId}`}
              />
            ))
          : null}
        {status === 'done' && !items.length ? <Message text={t('address.searchEmpty')} testID="address-search-empty" /> : null}
        {status === 'unavailable' ? <Message text={t('address.searchUnavailable')} testID="address-search-unavailable" /> : null}
        {status === 'error' ? (
          <View style={styles.errorBox}>
            <Message text={t('address.searchFailed')} testID="address-search-error" />
            <Button variant="secondary" size="sm" fullWidth={false} title={t('common:actions.retry')} onPress={() => setAttempt((n) => n + 1)} testID="address-search-retry" />
          </View>
        ) : null}
        {placeFailed ? (
          <AppText variant="small" color="danger" style={styles.placeError} testID="address-search-place-error">
            {t('address.placeFailed')}
          </AppText>
        ) : null}
        <ResultRow icon="map-outline" primary={t('address.searchOnMap')} onPress={onClose} testID="address-search-on-map" />
      </ScrollView>
    </View>
  );
}

interface ResultRowProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  primary: string;
  secondary?: string | null;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}

function ResultRow({ icon, primary, secondary, busy, disabled, onPress, testID }: ResultRowProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={secondary ? `${primary}, ${secondary}` : primary}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
      testID={testID}
    >
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={colors.text} />
      </View>
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {primary}
        </AppText>
        {secondary ? (
          <AppText variant="small" color="textMuted" numberOfLines={1}>
            {secondary}
          </AppText>
        ) : null}
      </View>
      {busy ? <ActivityIndicator color={colors.primary} testID={`${testID}-busy`} /> : null}
    </Pressable>
  );
}

function Message({ text, testID }: { text: string; testID: string }) {
  return (
    <View style={styles.message} testID={testID}>
      <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
      <AppText variant="small" color="textMuted" style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.surface },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  back: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  section: { marginTop: spacing.sm, marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowPressed: { backgroundColor: colors.surfaceMuted },
  rowIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  message: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  errorBox: { alignItems: 'flex-start', paddingBottom: spacing.sm },
  placeError: { paddingVertical: spacing.sm },
});
