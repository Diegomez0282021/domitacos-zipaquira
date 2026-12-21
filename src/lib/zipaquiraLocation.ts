export const ZIPAQUIRA_CENTER = { lat: 5.02208, lng: -74.00481 };

export const ZIPAQUIRA_BOUNDS = {
  north: 5.105,
  south: 4.955,
  east: -73.92,
  west: -74.095,
} as const;

export function isWithinZipaquira(position: { lat: number; lng: number }) {
  return (
    position.lat >= ZIPAQUIRA_BOUNDS.south &&
    position.lat <= ZIPAQUIRA_BOUNDS.north &&
    position.lng >= ZIPAQUIRA_BOUNDS.west &&
    position.lng <= ZIPAQUIRA_BOUNDS.east
  );
}
