import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, type GeoAddress, type SavedAddress } from '@tezfiks/shared';
import {
  AppText,
  BAKU_REGION,
  Button,
  CenterPin,
  MAP_SHEET_OVERLAP,
  MapFab,
  MapSheet,
  Screen,
  TextField,
  TfMapView,
  type LatLng,
  type TfMapRef,
  colors,
  ensureLocationPermission,
  radii,
  spacing,
  useApi,
  useT,
} from '@tezfiks/mobile';
import {
  ADDRESS_MAX,
  applyGeoAddress,
  applyPin,
  applyPlaceAddress,
  confirmStreetAddress,
  hasPin,
  markStreetNotFound,
  needsStreetConfirmation,
  savedAddressToDraft,
  validateAddressDraft,
  type AddressDraft,
  type AddressTextField,
} from '../lib/address';
import { readPosition } from '../hooks/useCurrentLocation';
import { AddressConfirmStep } from './AddressConfirmStep';
import { AddressSearch } from './AddressSearch';

export interface AddressPickerProps {
  visible: boolean;
  value: AddressDraft;
  saved: SavedAddress[];
  saveAddress: boolean;
  saveLabel: string;
  onClose: () => void;
  onConfirm: (draft: AddressDraft, save: { saveAddress: boolean; saveLabel: string }) => void;
}

const PIN_DELTA = 0.01;
/** ~1 m: map region centres are reported with float noise. */
const SAME_PIN_EPS = 1e-5;
/** Reverse geocoding waits for the map to settle. */
const GEOCODE_DEBOUNCE_MS = 600;


/**
 * Board 02 B3 address step in the ride-hailing layout: the map fills the screen and is dragged under a fixed centre pin
 * (it lifts while the map moves), or tapped where the pin should go (the map glides there), with round back and
 * "my location" buttons over it. Tapping the address card opens the full-screen address search (AddressSearch). The sheet below shows the address
 * found for the pin (reverse geocoded by the API) and the saved addresses; its body holds only what the map cannot know,
 * the optional flat and floor (no street/building fields: the address comes from the pin, the search or the confirm
 * step). The pin is the dispatch truth.
 */
export function AddressPicker({ visible, value, saved, saveAddress, saveLabel, onClose, onConfirm }: AddressPickerProps) {
  const { t } = useT();
  const client = useApi();
  const mapRef = useRef<TfMapRef>(null);
  const [draft, setDraft] = useState<AddressDraft>(value);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [save, setSave] = useState(saveAddress);
  const [label, setLabel] = useState(saveLabel);
  const [geocoding, setGeocoding] = useState(false);
  const [locating, setLocating] = useState(false);
  /** The map is being dragged or animated: the centre pin is lifted. */
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // UX-C02 (board B3a): when the geocoder finds no street, the customer types it on the "Ünvanı təsdiqləyin" step.
  const [step, setStep] = useState<'map' | 'street'>('map');
  const [streetText, setStreetText] = useState('');
  const [streetError, setStreetError] = useState<string | null>(null);
  /** The full-screen address search is open over the map. */
  const [searching, setSearching] = useState(false);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      setDraft(value);
      setSave(saveAddress);
      setLabel(saveLabel);
      setError(null);
      setMoving(false);
      setSearching(false);
      setStreetText('');
      setStreetError(null);
      const unconfirmed = needsStreetConfirmation(value);
      setStep(unconfirmed && value.streetNotFound ? 'street' : 'map');
      // A pin without any address text yet (current location not geocoded yet): look it up now.
      if (unconfirmed && !value.streetNotFound && hasPin(value)) geocode(value.lat, value.lng);
    }
    // Reset only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const geocode = (lat: number, lng: number) => {
    const my = ++seq.current;
    setGeocoding(true);
    client
      .call(api.geo.reverse, { query: { lat, lng } })
      .then((geo) => {
        if (my === seq.current) setDraft((d) => applyGeoAddress(d, geo));
      })
      .catch(() => {
        // Not silent (UX-C02): without a street the confirm step asks for it.
        if (my === seq.current) setDraft((d) => markStreetNotFound(d));
      })
      .finally(() => {
        if (my === seq.current) setGeocoding(false);
      });
  };

  /** True when (lat, lng) is the current pin (the map reports its initial region on load; that is not a move). */
  const isCurrentPin = (lat: number, lng: number) => {
    const d = draftRef.current;
    return d.lat !== null && d.lng !== null && Math.abs(d.lat - lat) < SAME_PIN_EPS && Math.abs(d.lng - lng) < SAME_PIN_EPS;
  };

  const movePin = (lat: number, lng: number, opts: { geocode?: boolean; animate?: boolean } = {}) => {
    if (isCurrentPin(lat, lng) && !opts.animate) return;
    setDraft((d) => applyPin(d, lat, lng));
    setError(null);
    if (opts.animate) mapRef.current?.animateToRegion?.({ latitude: lat, longitude: lng, latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA }, 400);
    if (opts.geocode !== false) {
      if (timer.current) clearTimeout(timer.current);
      // "Finding the address..." right away, not only once the debounce fires: the old text no longer applies.
      setGeocoding(true);
      timer.current = setTimeout(() => geocode(lat, lng), GEOCODE_DEBOUNCE_MS);
    }
  };

  /** A search result: its address is already resolved, so no reverse geocoding; the map flies to it at street zoom. */
  const pickPlace = (geo: GeoAddress) => {
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    setGeocoding(false);
    setError(null);
    setDraft((d) => applyPlaceAddress(d, geo));
    setSearching(false);
    mapRef.current?.animateToRegion?.({ latitude: geo.lat, longitude: geo.lng, latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA }, 400);
  };

  /**
   * A tap on the map puts the pin there at once; the map then glides so the centre pin sits on it (zoom kept). From the
   * "Ünvanı təsdiqləyin" step too (BUG-008): it goes back to the map step.
   */
  const tapMap = (p: LatLng) => {
    setStep('map');
    movePin(p.latitude, p.longitude);
    mapRef.current?.panTo(p);
  };

  /** "Mənim yerim" moves the pin, so it works from the confirm step too and returns to the map step (BUG-008). */
  const useMyLocation = async () => {
    setStep('map');
    setLocating(true);
    const perm = await ensureLocationPermission();
    const pos = perm === 'granted' ? await readPosition() : null;
    setLocating(false);
    if (!pos) {
      setError(t(perm === 'granted' ? 'address.locationUnavailable' : 'address.locationDenied'));
      return;
    }
    movePin(pos.lat, pos.lng, { animate: true });
  };

  const pickSaved = (a: SavedAddress) => {
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    setGeocoding(false);
    setDraft(savedAddressToDraft(a));
    setSave(false);
    mapRef.current?.animateToRegion?.({ latitude: a.lat, longitude: a.lng, latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA }, 400);
  };

  const finish = (d: AddressDraft) => {
    const problem = validateAddressDraft(d);
    if (problem) {
      setStep('map');
      setError(t(problem));
      return;
    }
    if (save && !label.trim()) {
      setStep('map');
      setError(t('address.labelRequired'));
      return;
    }
    onConfirm(d, { saveAddress: save, saveLabel: label });
  };

  const confirm = () => {
    if (needsStreetConfirmation(draft)) {
      setError(null);
      setStreetText([draft.street, draft.building].filter((s) => s.trim()).join(' '));
      setStep('street');
      return;
    }
    finish(draft);
  };

  const confirmStreet = () => {
    if (!streetText.trim()) {
      setStreetError(t('address.streetRequired'));
      return;
    }
    const next = confirmStreetAddress(draft, streetText);
    setDraft(next);
    finish(next);
  };

  const setField = (f: AddressTextField | 'formatted', v: string) => setDraft((d) => ({ ...d, [f]: v }));
  const initialRegion = hasPin(value) ? { latitude: value.lat, longitude: value.lng, latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA } : BAKU_REGION;
  const pinText = draft.formatted.trim();

  const footer =
    step === 'street' ? (
      <Button title={t('address.confirm')} onPress={confirmStreet} testID="address-street-confirm" />
    ) : (
      <>
        {error ? (
          <AppText variant="small" color="danger" testID="address-error">
            {error}
          </AppText>
        ) : null}
        <Button title={t('address.confirm')} onPress={confirm} disabled={geocoding} testID="address-confirm" />
      </>
    );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={searching ? () => setSearching(false) : onClose} testID="address-picker-modal">
      <Screen padded={false} style={styles.root} testID="address-picker">
        <View style={styles.mapArea}>
          <TfMapView
            ref={mapRef}
            initialRegion={initialRegion}
            onRegionChangeStart={(byUser) => {
              setMoving(true);
              // BUG-008: the map stays live on the "Ünvanı təsdiqləyin" step; a finger on it means "move the pin", so
              // the picker goes back to the map step while the map follows the finger (camera animations do not count).
              if (byUser) setStep('map');
            }}
            onRegionChangeComplete={(r) => {
              setMoving(false);
              movePin(r.latitude, r.longitude);
            }}
            onPress={tapMap}
            showsUserLocation
            bottomInset={MAP_SHEET_OVERLAP}
          />
          <CenterPin lifted={moving} testID="address-pin" />
          <MapFab icon="arrow-back" onPress={onClose} accessibilityLabel={t('common:actions.close')} style={styles.close} testID="address-close" />
          <MapFab
            icon="locate"
            busy={locating}
            onPress={() => void useMyLocation()}
            accessibilityLabel={t('address.useMyLocation')}
            style={styles.locate}
            testID="address-locate"
          />
        </View>
        {step === 'street' && hasPin(draft) ? (
          <MapSheet testID="address-sheet" footer={footer} maxBodyRatio={0.45}>
            <AddressConfirmStep
              lat={draft.lat}
              lng={draft.lng}
              street={streetText}
              onStreetChange={(v) => {
                setStreetText(v);
                setStreetError(null);
              }}
              apartment={draft.apartment}
              onApartmentChange={(v) => setField('apartment', v)}
              floor={draft.floor}
              onFloorChange={(v) => setField('floor', v)}
              error={streetError}
              onBack={() => setStep('map')}
            />
          </MapSheet>
        ) : (
          <MapSheet
            testID="address-sheet"
            maxBodyRatio={0.3}
            footer={footer}
            header={
              <View>
                <AppText variant="h2" accessibilityRole="header">
                  {t('address.title')}
                </AppText>
                <AppText variant="small" color="textMuted" style={styles.subtitle}>
                  {t('address.subtitle')}
                </AppText>
                {/* The address found for the pin (what the handyman will see as the destination); tapping it searches. */}
                <Pressable
                  onPress={() => setSearching(true)}
                  accessibilityRole="button"
                  accessibilityHint={t('address.searchOpen')}
                  style={({ pressed }) => [styles.current, pressed ? styles.currentPressed : null]}
                  testID="address-current"
                >
                  <View style={styles.currentIcon}>
                    <Ionicons name="location" size={16} color={colors.textInverse} />
                  </View>
                  <AppText
                    variant="bodyStrong"
                    color={geocoding || !pinText ? 'textMuted' : 'text'}
                    numberOfLines={2}
                    style={styles.flex}
                    testID="address-current-text"
                  >
                    {geocoding ? t('address.locating') : pinText || t('address.choose')}
                  </AppText>
                  <Ionicons name="search" size={20} color={colors.text} testID="address-search-open" />
                </Pressable>
                {!geocoding && draft.streetNotFound && needsStreetConfirmation(draft) ? (
                  <AppText variant="small" color="textMuted" style={styles.hint} testID="address-street-hint">
                    {t('address.streetNotFound')}
                  </AppText>
                ) : null}
                {saved.length ? (
                  <View style={styles.saved}>
                    <AppText variant="caption" color="textMuted" style={styles.savedTitle}>
                      {t('address.saved')}
                    </AppText>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                      {saved.map((a) => (
                        <Pressable key={a.id} onPress={() => pickSaved(a)} style={styles.chip} testID={`saved-address-${a.id}`} accessibilityRole="button">
                          <Ionicons name={a.isSite ? 'business-outline' : 'bookmark-outline'} size={14} color={colors.primaryDark} />
                          <AppText variant="small" numberOfLines={1} style={styles.chipText}>
                            {a.label || a.formatted}
                          </AppText>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>
            }
          >
            {/*
              No street or building fields: the address comes from the pin, the search or the "Ünvanı təsdiqləyin" step.
              Only what the map cannot know stays, optional: the flat and the floor.
            */}
            <View style={styles.unitHeader}>
              <AppText variant="bodyStrong">{t('address.unitLabel')}</AppText>
              <AppText variant="small" color="textMuted">
                {t('address.optional')}
              </AppText>
            </View>
            <View style={styles.row}>
              <View style={styles.flex}>
                <TextField
                  value={draft.apartment}
                  onChangeText={(v) => setField('apartment', v)}
                  placeholder={t('address.apartmentPlaceholder')}
                  accessibilityLabel={t('common:fields.apartment')}
                  maxLength={ADDRESS_MAX.apartment}
                  testID="address-apartment"
                />
              </View>
              <View style={styles.flex}>
                <TextField
                  value={draft.floor}
                  onChangeText={(v) => setField('floor', v)}
                  placeholder={t('address.floorPlaceholder')}
                  accessibilityLabel={t('common:fields.floor')}
                  maxLength={ADDRESS_MAX.floor}
                  testID="address-floor"
                />
              </View>
            </View>
            <View style={styles.saveRow}>
              <AppText variant="bodyStrong" style={styles.flex}>
                {t('address.saveToBook')}
              </AppText>
              <Switch
                value={save}
                onValueChange={setSave}
                trackColor={{ true: colors.primary, false: colors.border }}
                thumbColor={colors.surface}
                testID="address-save-toggle"
              />
            </View>
            {save ? (
              <TextField label={t('address.label')} placeholder={t('address.labelPlaceholder')} value={label} onChangeText={setLabel} maxLength={60} testID="address-label" />
            ) : null}
            <AppText variant="caption" color="textMuted">
              {t('address.pinHint')}
            </AppText>
          </MapSheet>
        )}
        {searching ? (
          <AddressSearch
            bias={hasPin(draft) ? { lat: draft.lat, lng: draft.lng } : null}
            saved={saved}
            onPickPlace={pickPlace}
            onPickSaved={(a) => {
              pickSaved(a);
              setSearching(false);
            }}
            onClose={() => setSearching(false)}
          />
        ) : null}
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { backgroundColor: colors.surface },
  mapArea: { flex: 1, minHeight: 160 },
  close: { position: 'absolute', top: spacing.md, left: spacing.lg },
  locate: { position: 'absolute', right: spacing.lg, bottom: MAP_SHEET_OVERLAP + spacing.md },
  subtitle: { marginTop: spacing.xxs },
  current: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  currentPressed: { opacity: 0.7 },
  currentIcon: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saved: { marginTop: spacing.md },
  savedTitle: { marginBottom: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginRight: spacing.sm,
    maxWidth: 220,
  },
  chipText: { marginLeft: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.sm },
  hint: { marginTop: spacing.xs, paddingHorizontal: spacing.xs },
  unitHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.xs },
  saveRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
});
