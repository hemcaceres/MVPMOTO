export type LatLng = {
  lat: number;
  lng: number;
};

export type RutaGeoJson = {
  type: 'LineString';
  coordinates: [number, number][];
};
