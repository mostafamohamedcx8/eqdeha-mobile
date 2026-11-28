import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { PROVIDER_GOOGLE } from 'react-native-maps';

import type { MapCanvasHandle, MapCanvasProps } from './types';

const ZOOM = 16; // ~ a few streets — same as the free map

/**
 * Google's map (react-native-maps, Google provider on Android AND iOS — needs GOOGLE_MAPS_ANDROID_KEY /
 * GOOGLE_MAPS_IOS_KEY at build time, see app.config.js). Same contract as the free map: the screen draws the pin on
 * top; the map reports the point under the center when it stops, `onUserMove` on a finger drag, `animateTo` moves it.
 * Drawing the map in the app costs nothing (Maps SDK for Android / iOS are free); search goes through our backend.
 */
export const GoogleMapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function GoogleMapCanvas(
  { initial, onCenterChange, onUserMove },
  ref,
) {
  const map = useRef<MapView>(null);

  useImperativeHandle(ref, () => ({
    animateTo: ({ lat, lng }) => map.current?.animateCamera({ center: { latitude: lat, longitude: lng }, zoom: ZOOM }, { duration: 500 }),
  }));

  return (
    <MapView
      ref={map}
      provider={PROVIDER_GOOGLE}
      style={StyleSheet.absoluteFill}
      initialCamera={{ center: { latitude: initial.lat, longitude: initial.lng }, zoom: ZOOM, heading: 0, pitch: 0 }}
      showsUserLocation
      showsMyLocationButton={false} // the screen has its own ⌖ button
      showsCompass={false}
      toolbarEnabled={false} // no "open in Google Maps" buttons over our sheet
      rotateEnabled={false}
      pitchEnabled={false}
      moveOnMarkerPress={false}
      onRegionChangeStart={(_region, details) => {
        if (details?.isGesture) onUserMove?.();
      }}
      onRegionChangeComplete={(region) => onCenterChange({ lat: region.latitude, lng: region.longitude })}
    />
  );
});
