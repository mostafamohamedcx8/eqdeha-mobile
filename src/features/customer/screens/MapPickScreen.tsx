import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorMessage } from '@/api/client';
import { cachedServiceAreaCenter, serviceAreaCenter, type PlaceSuggestion } from '@/api/places';
import { BackIcon, LocateIcon, MapPinSolid, PinIcon } from '@/components/icons';
import { MapCanvas } from '@/components/map/MapCanvas';
import type { LatLng, MapCanvasHandle } from '@/components/map/types';
import {
  AppText,
  Button,
  ScreenContainer,
  SearchInput,
  Segmented,
  TextField,
  shadow,
  useDesignInsets,
} from '@/components/ui';
import { PlaceSuggestions } from '@/features/customer/components/PlaceSuggestions';
import { type PickedPlace, usePlaceSearch } from '@/features/customer/usePlaceSearch';
import { AREA_CENTER, pinPlaceResponse } from '@/mocks/customer';
import type { MapPlace } from '@/mocks/types';
import { hasPoint, type MapMode, useOrderDraft } from '@/store/orderDraft';
import { colors, fontSize, radii, spacing } from '@/theme';
import { showErrorPopup } from '@/utils/alert';
import { autoLocate, findPlace, getMyLocation, placeAt } from '@/utils/location';
import { goBack } from '@/utils/nav';

/**
 * 09-MapPick: drag the map under the center pin. `?mode=end` (delivery, default) or `start` (pickup).
 * `?kind=anywhere` ("order from anywhere"): `mode=start` = ONLY the buying point (no tabs), `mode=end` = delivery ON THE
 * MAP only (the price is the road km between the two points, so no typed-only address).
 * `?kind=shops|anything` (07-ShopOrder / 08-AnyOrder): delivery only (no start-point tab), and the address may be typed without the map
 * (saved with lat/lng null). Address + building + floor are always required; apartment / landmark optional.
 */
/** Search bar height, and how far the sheet's rounded top overlaps the map. */
const SEARCH_H = 48;
const SHEET_OVERLAP = 20;

/** Keyboard on screen (the sheet then drops its bottom safe-area padding and the extras). */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

export default function MapPickScreen() {
  const params = useLocalSearchParams<{ mode?: MapMode; kind?: 'shops' | 'anything' | 'anywhere' }>();
  const anywhere = params.kind === 'anywhere';
  // the buying point of an "order anywhere" order: one point, no delivery tab
  const buyOnly = anywhere && params.mode === 'start';
  const shopsOnly = params.kind === 'shops' || params.kind === 'anything' || (anywhere && !buyOnly);
  const back = () => goBack(params.kind === 'shops' ? '/shop-order' : anywhere ? '/anywhere-order' : '/any-order');
  const inset = useDesignInsets();
  const safe = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const [searchFocused, setSearchFocused] = useState(false);
  // typing in the map search: the sheet shrinks to the address line + confirm, the suggestions get the room
  const searching = keyboardOpen && searchFocused;
  const [mapHeight, setMapHeight] = useState(0);
  const draft = useOrderDraft();
  const map = useRef<MapCanvasHandle>(null);

  const [mode, setMode] = useState<MapMode>(buyOnly || (!shopsOnly && params.mode === 'start') ? 'start' : 'end');
  const savedDelivery = hasPoint(draft.delivery) ? draft.delivery : null;
  const startAt = (params.mode === 'start' && !shopsOnly ? draft.pickup ?? savedDelivery : savedDelivery ?? draft.pickup) ?? cachedServiceAreaCenter() ?? AREA_CENTER;
  const [center, setCenter] = useState<LatLng>({ lat: startAt.lat, lng: startAt.lng });
  // shops orders only: the customer typed the address instead of using the map
  const typingAllowed = shopsOnly && !anywhere;
  const [textOnly, setTextOnly] = useState(typingAllowed && draft.delivery != null && !hasPoint(draft.delivery));
  const [addressText, setAddressText] = useState(draft.delivery?.address ?? '');
  const [place, setPlace] = useState<MapPlace>(pinPlaceResponse.data);
  const [query, setQuery] = useState('');
  const [building, setBuilding] = useState(draft.delivery?.building ?? '');
  const [floor, setFloor] = useState(draft.delivery?.floor ?? '');
  const [apartment, setApartment] = useState(draft.delivery?.apartment ?? '');
  const [landmark, setLandmark] = useState(draft.delivery?.landmark ?? '');
  const [placeName, setPlaceName] = useState(draft.pickup?.address ?? '');
  const [submitted, setSubmitted] = useState(false);
  const end = mode === 'end';
  // search-as-you-type (backend → Google), nearest to where the map is
  const places = usePlaceSearch(query, center);
  // the suggestion the user picked: its name is shown when the map arrives there (no second, paid street lookup)
  const picked = useRef<PickedPlace | null>(null);

  // Street name for the point under the pin.
  useEffect(() => {
    const p = picked.current;
    if (p && Math.abs(p.lat - center.lat) < 0.0002 && Math.abs(p.lng - center.lng) < 0.0002) {
      setPlace({ title: p.title, subtitle: p.subtitle, lat: center.lat, lng: center.lng });
      return;
    }
    picked.current = null;
    let active = true;
    placeAt(center).then((p) => active && setPlace(p));
    return () => {
      active = false;
    };
  }, [center]);

  // Opening a tab that has no saved point yet → find the user with GPS and put the pin there (free, on the phone).
  // Stops as soon as the user takes over (drags the map, searches, or taps "my location").
  const userTookOver = useRef(false);
  const takeOver = () => {
    userTookOver.current = true;
  };
  useEffect(() => {
    const saved = params.mode === 'start' && !shopsOnly ? draft.pickup : savedDelivery;
    if (saved || textOnly) return;
    let unmounted = false;
    let located = false;
    // no saved point: open on the real service area (backend config) until GPS finds the user
    if (!cachedServiceAreaCenter()) {
      serviceAreaCenter().then((c) => {
        if (c && !unmounted && !located && !userTookOver.current) map.current?.animateTo(c);
      });
    }
    autoLocate(
      (p) => {
        located = true;
        map.current?.animateTo(p);
      },
      () => unmounted || userTookOver.current,
    );
    return () => {
      unmounted = true;
    };
    // once, on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const locateMe = async () => {
    takeOver();
    const me = await getMyLocation();
    if (me) map.current?.animateTo(me);
  };

  const choose = async (s: PlaceSuggestion) => {
    takeOver();
    places.close(s.title);
    setQuery(s.title);
    try {
      const p = await places.pick(s);
      picked.current = p;
      setPlace({ title: p.title, subtitle: p.subtitle, lat: p.lat, lng: p.lng });
      map.current?.animateTo(p);
    } catch (e) {
      showErrorPopup(errorMessage(e));
    }
  };

  // keyboard "search": the first suggestion; no suggestions (map search off on the server) → the phone's geocoder
  const search = async () => {
    takeOver();
    if (places.items.length) return choose(places.items[0]);
    const found = await findPlace(query);
    if (found) map.current?.animateTo(found);
    else if (query.trim()) showErrorPopup('ملقيناش المكان ده، جرّب اسم شارع تاني أو حرّك الخريطة.', 'مفيش نتايج');
  };

  const confirm = () => {
    setSubmitted(true);
    if (end) {
      if (!building.trim() || !floor.trim() || (textOnly && !addressText.trim())) return;
      draft.setDelivery({
        address: textOnly ? addressText.trim() : place.title,
        building: building.trim(),
        floor: floor.trim(),
        apartment: apartment.trim(),
        landmark: landmark.trim(),
        lat: textOnly ? null : center.lat,
        lng: textOnly ? null : center.lng,
      });
    } else {
      draft.setPickup({ lat: center.lat, lng: center.lng, address: placeName.trim() || place.subtitle });
    }
    back();
  };

  const required = (v: string) => (submitted && !v.trim() ? 'مطلوب' : null);

  const topY = inset.top(50);
  const showingSuggestions = places.items.length > 0 || places.loading;
  // the suggestions live in the map area, under the search bar, and stop before the sheet's rounded top
  const suggestionsMax = mapHeight ? Math.max(60, mapHeight - topY - SEARCH_H - spacing.ml - SHEET_OVERLAP - spacing.md) : 200;

  return (
    <ScreenContainer scroll={false}>
      {textOnly ? (
        <View style={[styles.textOnlyArea, { paddingTop: inset.top(50) }]}>
          <View style={styles.searchRow}>
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="رجوع" style={[styles.back, shadow.card]}>
              <BackIcon color={colors.text} />
            </Pressable>
            <View style={styles.flex}>
              <AppText size={fontSize.lg} weight="bold">
                اكتب عنوانك
              </AppText>
              <AppText size={fontSize.sm} color={colors.textMuted}>
                من غير خريطة
              </AppText>
            </View>
          </View>
          <AppText size={fontSize.body2} lineHeight={1.6} color={colors.textMuted}>
            المندوب هيوصلك بالعنوان المكتوب وبالشات، فاكتبه بالتفصيل: الشارع والمنطقة وعلامة مميزة قريبة.
          </AppText>
          <Pressable onPress={() => setTextOnly(false)} accessibilityRole="button" style={styles.switchLink}>
            <AppText size={fontSize.body2} weight="bold" color={colors.primary}>
              حدد مكانك على الخريطة أحسن
            </AppText>
          </Pressable>
        </View>
      ) : (
      <View style={styles.mapArea} onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
        <MapCanvas ref={map} initial={center} onCenterChange={setCenter} onUserMove={takeOver} />

        {/* center pin: its tip sits on the map center */}
        <View pointerEvents="none" style={styles.pinLayer}>
          <View style={styles.pinLabel}>
            <AppText size={fontSize.sm} weight="bold" color={colors.textOnPrimary}>
              {end ? 'التوصيل هنا' : 'الشراء من هنا'}
            </AppText>
          </View>
          <View style={styles.pinIcon}>
            <MapPinSolid width={44} height={56} fill={end ? colors.accent : colors.primary} dot={end ? colors.primary : colors.surface} dotR={4.5} />
          </View>
        </View>
        <View pointerEvents="none" style={styles.pinShadowLayer}>
          <View style={styles.pinShadow} />
        </View>

        <View style={[styles.top, { top: topY }]}>
          <View style={styles.searchRow}>
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="رجوع" style={[styles.back, shadow.card]}>
              <BackIcon color={colors.text} />
            </Pressable>
            <View style={styles.flex}>
              <SearchInput
                value={query}
                onChangeText={setQuery}
                onSubmit={search}
                placeholder="دوّر على شارع أو مكان"
                height={SEARCH_H}
                elevated
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
              />
            </View>
          </View>
          <PlaceSuggestions items={places.items} loading={places.loading} onPick={choose} maxHeight={suggestionsMax} />
          {shopsOnly || buyOnly || places.items.length || places.loading ? null : (
            <Segmented
              tone="onWhite"
              style={shadow.card}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'start', label: 'نقطة البداية' },
                { value: 'end', label: 'نقطة التوصيل' },
              ]}
            />
          )}
        </View>

        {/* never on top of the suggestions or squeezed above the keyboard */}
        {keyboardOpen || showingSuggestions ? null : (
          <Pressable onPress={locateMe} accessibilityRole="button" accessibilityLabel="استخدم مكاني الحالي" style={[styles.locate, shadow.card]}>
            <LocateIcon size={22} color={colors.primary} />
          </Pressable>
        )}
      </View>
      )}

      {/* pinned to the bottom (just above the keyboard when it is open); the confirm button is always its last row */}
      <View style={[styles.sheet, shadow.sheet, { paddingBottom: keyboardOpen ? spacing.md : safe.bottom + spacing.md }]}>
        {keyboardOpen ? null : <View style={styles.handle} />}
        {textOnly ? (
          <TextField
            size="xxs"
            placeholder="العنوان: الشارع والمنطقة – مثلاً: ش. المدرسة، عزبة سكينة"
            accessibilityLabel="العنوان"
            value={addressText}
            onChangeText={setAddressText}
            maxLength={255}
            error={required(addressText)}
          />
        ) : (
          <View style={styles.placeRow}>
            <View style={styles.placeIcon}>
              <PinIcon size={17} color={colors.accentIcon} />
            </View>
            <View style={styles.flex}>
              <AppText size={fontSize.body2} color={colors.textMuted} lineHeight={1.45} numberOfLines={keyboardOpen ? 1 : 2}>
                <AppText size={fontSize.body} weight="bold">
                  {end ? 'هنوصّلك هنا: ' : 'المندوب هيشتري من هنا: '}
                </AppText>
                {place.subtitle}
              </AppText>
              {keyboardOpen ? null : (
                <AppText size={fontSize.xs} color={colors.textMuted} numberOfLines={1}>
                  حرّك الخريطة لحد ما الدبوس ييجي على المكان
                </AppText>
              )}
            </View>
          </View>
        )}

        {searching ? null : end ? (
          <>
            <View style={styles.grid3}>
              <View style={styles.flex}>
                <TextField
                  size="xxs"
                  textAlign="center"
                  placeholder="العمارة"
                  accessibilityLabel="رقم العمارة"
                  value={building}
                  onChangeText={setBuilding}
                  error={required(building)}
                />
              </View>
              <View style={styles.flex}>
                <TextField
                  size="xxs"
                  textAlign="center"
                  placeholder="الدور"
                  accessibilityLabel="الدور"
                  value={floor}
                  onChangeText={setFloor}
                  error={required(floor)}
                />
              </View>
              <View style={styles.flex}>
                <TextField size="xxs" textAlign="center" placeholder="الشقة (اختياري)" accessibilityLabel="الشقة" value={apartment} onChangeText={setApartment} />
              </View>
            </View>
            <View style={styles.landmarkBlock}>
              <TextField
                size="xxs"
                placeholder="علامة مميزة (اختياري) – مثلاً: جنب الصيدلية"
                accessibilityLabel="علامة مميزة"
                value={landmark}
                onChangeText={setLandmark}
                maxLength={100}
              />
              {typingAllowed && !textOnly && !keyboardOpen ? (
                <Pressable onPress={() => setTextOnly(true)} accessibilityRole="button" hitSlop={8} style={styles.mapOffLink}>
                  <AppText size={fontSize.sm} weight="bold" color={colors.primary}>
                    مش عايز تستخدم الخريطة؟ اكتب العنوان بس
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          </>
        ) : (
          <TextField
            size="xxs"
            placeholder="اسم المكان (اختياري) – مثلاً: كشك عم محمد"
            accessibilityLabel="اسم المكان"
            value={placeName}
            onChangeText={setPlaceName}
            maxLength={100}
          />
        )}

        <Button title={end ? 'تأكيد مكان التوصيل' : 'تأكيد مكان الشراء'} weight="extrabold" textSize={fontSize.lg} style={styles.confirm} onPress={confirm} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mapArea: { flex: 1, overflow: 'hidden' },
  textOnlyArea: { flex: 1, paddingHorizontal: spacing.xxl, gap: spacing.lg, backgroundColor: colors.background },
  switchLink: { alignSelf: 'center', paddingVertical: spacing.xs },
  pinLayer: { position: 'absolute', top: 0, start: 0, end: 0, bottom: '50%', alignItems: 'center', justifyContent: 'flex-end' },
  pinLabel: { paddingHorizontal: spacing.ml, paddingVertical: spacing.xs, borderRadius: 8, backgroundColor: colors.text },
  pinIcon: { marginTop: spacing.xs },
  pinShadowLayer: { position: 'absolute', start: 0, end: 0, bottom: 0, top: '50%', alignItems: 'center', paddingTop: 2 },
  pinShadow: { width: 14, height: 5, borderRadius: 7, backgroundColor: colors.pinShadow },
  top: { position: 'absolute', start: spacing.xxl, end: spacing.xxl, gap: spacing.ml },
  searchRow: { flexDirection: 'row', gap: spacing.ml },
  back: { width: 48, height: 48, borderRadius: radii.input, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  // design: left 16px = end side in RTL
  locate: {
    position: 'absolute',
    end: spacing.xxl,
    bottom: SHEET_OVERLAP + spacing.lg,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // compact: content height only (≈ 35–40 % of a 640px screen), anchored under the map
  sheet: {
    marginTop: -SHEET_OVERLAP,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xxl,
    gap: spacing.sm,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  placeIcon: { width: 34, height: 34, borderRadius: radii.md, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center' },
  grid3: { flexDirection: 'row', gap: spacing.sm },
  landmarkBlock: { gap: spacing.xs },
  mapOffLink: { alignSelf: 'flex-start', paddingVertical: spacing.xxs },
  confirm: { height: 48 },
});
