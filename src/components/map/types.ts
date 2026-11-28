export type LatLng = { lat: number; lng: number };

export type MapCanvasHandle = {
  /** Move the map so this point is under the center pin. */
  animateTo: (p: LatLng) => void;
};

export type MapCanvasProps = {
  initial: LatLng;
  /** Called when the map stops moving, with the point under the center pin. */
  onCenterChange: (center: LatLng) => void;
  /** Called while the user drags the map with a finger (not on animateTo). */
  onUserMove?: () => void;
};
