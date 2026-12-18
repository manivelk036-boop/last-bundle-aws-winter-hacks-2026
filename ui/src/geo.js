// Geo helpers for Last Bundle pickup maps.
//
// Privacy rule that shapes everything here: a pickup's exact pin is treated
// exactly like its exact address — hidden until a volunteer accepts.
// Before acceptance only an approximate area (a grid-cell centre roughly
// 500 m across, never the exact spot) may be shown or shared.

export const DEFAULT_MAP_CENTER = { latitude: 13.0827, longitude: 80.2707 }; // Chennai
export const DEFAULT_MAP_ZOOM = 12;
export const APPROX_AREA_RADIUS_METERS = 700;

// ~0.008 degrees is roughly 890 m of latitude (similar longitude near
// Chennai), so a cell centre is at most ~630 m from any point in the cell.
const APPROX_CELL_DEGREES = 0.008;
const MIN_APPROX_OFFSET_METERS = 150;

const round = (value, places) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

function toNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// Accepts numbers or numeric strings (form inputs). Both coordinates must
// be present and in range; anything else is rejected, never guessed.
export function validateCoordinates(latitude, longitude) {
  const lat = toNumber(latitude);
  const lng = toNumber(longitude);
  if (lat === null || lng === null) {
    return { ok: false, error: 'A map pin needs both latitude and longitude.' };
  }
  if (lat < -90 || lat > 90) {
    return { ok: false, error: 'Latitude must be between -90 and 90.' };
  }
  if (lng < -180 || lng > 180) {
    return { ok: false, error: 'Longitude must be between -180 and 180.' };
  }
  return { ok: true, latitude: round(lat, 6), longitude: round(lng, 6) };
}

// Normalises {latitude, longitude} objects and [lat, lng] pairs (Leaflet
// style) to a validated {latitude, longitude}, or null.
export function normalizeCoordinates(point) {
  if (!point) return null;
  const [lat, lng] = Array.isArray(point) ? point : [point.latitude, point.longitude];
  const result = validateCoordinates(lat, lng);
  return result.ok ? { latitude: result.latitude, longitude: result.longitude } : null;
}

export function pickupCoordinates(pickup) {
  return normalizeCoordinates(pickup);
}

export function hasCoordinates(pickup) {
  return pickupCoordinates(pickup) !== null;
}

export function haversineKm(from, to) {
  const a = normalizeCoordinates(from);
  const b = normalizeCoordinates(to);
  if (!a || !b) return null;
  const earthRadiusKm = 6371;
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const haversine = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(haversine)));
}

// Deterministic privacy fuzz: snap the exact pin to the centre of its
// ~890 m grid cell. Same input always gives the same approximate area, the
// exact spot is somewhere inside the surrounding circle (never the centre
// marker itself), and the centre is always within ~1 km of the exact pin.
// If the exact pin happens to sit almost on the cell centre, nudge the
// centre one step north so the two never effectively coincide.
export function approximateCoordinates(latitude, longitude) {
  const exact = normalizeCoordinates({ latitude, longitude });
  if (!exact) return null;
  const cellCentre = (value) => (Math.floor(value / APPROX_CELL_DEGREES) + 0.5) * APPROX_CELL_DEGREES;
  let approx = {
    latitude: round(cellCentre(exact.latitude), 5),
    longitude: round(cellCentre(exact.longitude), 5),
  };
  if ((haversineKm(exact, approx) ?? 0) * 1000 < MIN_APPROX_OFFSET_METERS) {
    approx = { ...approx, latitude: round(approx.latitude + APPROX_CELL_DEGREES / 4, 5) };
  }
  approx = {
    latitude: Math.max(-89.996, Math.min(89.996, approx.latitude)),
    longitude: approx.longitude > 180 ? approx.longitude - 360 : approx.longitude,
  };
  return { ...approx, radiusMeters: APPROX_AREA_RADIUS_METERS };
}

// What may be shown/shared before a volunteer accepts: area hint text plus
// the approximate circle. Exact coordinates are structurally absent.
export function publicPickupLocation(pickup) {
  const exact = pickupCoordinates(pickup);
  return {
    areaHint: pickup?.areaHint || '',
    approximate: exact ? approximateCoordinates(exact.latitude, exact.longitude) : null,
    exactVisible: false,
    latitude: null,
    longitude: null,
  };
}

export function formatDistance(km, { approximate = false } = {}) {
  if (km === null || km === undefined || !Number.isFinite(km) || km < 0) return '';
  const prefix = approximate ? '~' : '';
  if (km < 1) return `${prefix}${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `${prefix}${km.toFixed(1)} km`;
  return `${prefix}${Math.round(km)} km`;
}

// Approximate distance from a volunteer's position to a pickup they have
// not accepted yet — measured to the approximate area centre, so it can
// never triangulate the exact pin.
export function approximateDistanceKm(fromPoint, pickup) {
  const from = normalizeCoordinates(fromPoint);
  const exact = pickupCoordinates(pickup);
  if (!from || !exact) return null;
  const approx = approximateCoordinates(exact.latitude, exact.longitude);
  return haversineKm(from, approx);
}

// Directions link for AFTER acceptance (exact pin), or with a plain
// address string when no pin was dropped. Returns null for anything else
// so callers cannot accidentally build a link from fuzzy data.
export function googleMapsDirectionsUrl(destination) {
  if (typeof destination === 'string' && destination.trim()) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination.trim())}`;
  }
  const point = normalizeCoordinates(destination);
  if (!point) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${point.latitude},${point.longitude}`;
}

// Free Google Maps embed (no API key, no billing — the Google Maps
// JavaScript API needs both, so we never load it). Callers MUST pass the
// approximate point before a volunteer accepts and the exact point only
// for the coordinator / after acceptance, same rule as the address.
// Embed limits: one Google marker, no custom pins/circle/legend.
export function googleMapsEmbedUrl(point, { zoom = 15 } = {}) {
  const normalized = normalizeCoordinates(point);
  if (!normalized) return null;
  const z = Math.max(3, Math.min(19, Math.round(Number(zoom) || 15)));
  return `https://maps.google.com/maps?q=${normalized.latitude},${normalized.longitude}&z=${z}&output=embed`;
}

// Share-safety check: true only when `text` contains none of the pickup's
// private fields — exact address, instructions, active/revoked codes, or
// the exact coordinates at any common precision.
export function isShareSafeText(text, pickup) {
  const haystack = String(text ?? '');
  if (!haystack) return true;
  const secrets = [
    pickup?.pickupAddress,
    pickup?.instructions,
    pickup?.activeCode,
    ...(pickup?.revokedCodes || []),
  ].filter((value) => typeof value === 'string' && value.trim().length >= 4);
  if (secrets.some((secret) => haystack.includes(secret.trim()))) return false;
  const exact = pickupCoordinates(pickup);
  if (exact) {
    for (const places of [6, 5, 4]) {
      if (haystack.includes(exact.latitude.toFixed(places))) return false;
      if (haystack.includes(exact.longitude.toFixed(places))) return false;
    }
    if (haystack.includes(`${exact.latitude},${exact.longitude}`)) return false;
    if (haystack.includes(`${exact.latitude}, ${exact.longitude}`)) return false;
  }
  return true;
}
