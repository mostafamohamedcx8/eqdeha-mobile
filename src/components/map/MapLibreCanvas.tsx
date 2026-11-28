import { Camera, type CameraRef, Map, UserLocation } from '@maplibre/maplibre-react-native';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';

import type { MapCanvasHandle, MapCanvasProps } from './types';

/**
 * Free map tiles (OpenStreetMap data, no API key, no usage limits): https://openfreemap.org.
 * The OSM attribution button stays visible — required by the data licence.
 */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const ZOOM = 16; // ~ a few streets

/**
 * Real map on phones (only in builds that include MapLibre — see MapCanvas.tsx): MapLibre + OpenFreeMap (free — no Google Maps key, unlike react-native-maps on Android).
 * The pin is drawn by the screen on top of it; the map reports the point under the center when it stops.
 */
export const MapLibreCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapLibreCanvas(
  { initial, onCenterChange, onUserMove },
  ref,
) {
  const camera = useRef<CameraRef>(null);

  useImperativeHandle(ref, () => ({
    animateTo: ({ lat, lng }) =>
      camera.current?.easeTo({
        center: [lng, lat],
        zoom: ZOOM,
        duration: 500,
      }),
  }));

  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={MAP_STYLE}
      touchRotate={false}
      touchPitch={false}
      compass={false}
      logo={false}
      onRegionIsChanging={(e) => {
        if (e.nativeEvent.userInteraction) onUserMove?.();
      }}
      onRegionDidChange={(e) => {
        const [lng, lat] = e.nativeEvent.center;
        onCenterChange({ lat, lng });
      }}>
      <Camera ref={camera} initialViewState={{ center: [initial.lng, initial.lat], zoom: ZOOM }} />
      <UserLocation />
    </Map>
  );
});
