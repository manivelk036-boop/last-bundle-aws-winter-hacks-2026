import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approximateCoordinates,
  approximateDistanceKm,
  formatDistance,
  googleMapsDirectionsUrl,
  googleMapsEmbedUrl,
  hasCoordinates,
  haversineKm,
  isShareSafeText,
  normalizeCoordinates,
  pickupCoordinates,
  publicPickupLocation,
  validateCoordinates,
} from './geo.js';

const CHENNAI = { latitude: 13.0827, longitude: 80.2707 };
const BENGALURU = { latitude: 12.9716, longitude: 77.5946 };

test('validateCoordinates accepts numbers and numeric strings, rounds to 6dp', () => {
  assert.deepEqual(validateCoordinates(13.08270001, 80.2707), {
    ok: true, latitude: 13.0827, longitude: 80.2707,
  });
  assert.equal(validateCoordinates('13.0827', '80.2707').ok, true);
  assert.equal(validateCoordinates(-33.8688, 151.2093).ok, true);
  assert.equal(validateCoordinates(90, 180).ok, true);
  assert.equal(validateCoordinates(-90, -180).ok, true);
});

test('validateCoordinates rejects out-of-range, empty, and non-numeric input', () => {
  for (const [lat, lng] of [
    [90.0001, 80], [-91, 80], [13, 180.5], [13, -181],
    [null, 80], [13, undefined], ['', 80], [13, '  '],
    ['north', 80], [NaN, 80], [13, Infinity], [true, 80],
  ]) {
    assert.equal(validateCoordinates(lat, lng).ok, false, `${lat},${lng}`);
  }
});

test('normalizeCoordinates handles objects, Leaflet pairs, and junk', () => {
  assert.deepEqual(normalizeCoordinates(CHENNAI), CHENNAI);
  assert.deepEqual(normalizeCoordinates([13.0827, 80.2707]), CHENNAI);
  assert.equal(normalizeCoordinates(null), null);
  assert.equal(normalizeCoordinates({ latitude: 999, longitude: 0 }), null);
  assert.equal(pickupCoordinates({ latitude: 13.0827 }), null);
  assert.equal(hasCoordinates({ ...CHENNAI }), true);
  assert.equal(hasCoordinates({ latitude: null, longitude: null }), false);
});

test('approximateCoordinates differs from exact, stays within ~1 km, is deterministic', () => {
  const samples = [
    CHENNAI,
    { latitude: 13.0604, longitude: 80.2496 },
    { latitude: 19.076, longitude: 72.8777 },
    { latitude: -33.8688, longitude: 151.2093 },
    { latitude: 13.084, longitude: 80.268 }, // near a grid-cell centre
  ];
  for (const exact of samples) {
    const approx = approximateCoordinates(exact.latitude, exact.longitude);
    assert.ok(approx, JSON.stringify(exact));
    assert.notDeepEqual(
      { latitude: approx.latitude, longitude: approx.longitude }, exact,
    );
    const offsetKm = haversineKm(exact, approx);
    assert.ok(offsetKm > 0.1, `offset too small: ${offsetKm} km for ${JSON.stringify(exact)}`);
    assert.ok(offsetKm < 1, `offset too large: ${offsetKm} km for ${JSON.stringify(exact)}`);
    assert.ok(approx.radiusMeters >= 500 && approx.radiusMeters <= 1000);
    // Deterministic: same exact pin -> same approximate area, every time.
    assert.deepEqual(approximateCoordinates(exact.latitude, exact.longitude), approx);
  }
  assert.equal(approximateCoordinates(999, 0), null);
  assert.equal(approximateCoordinates(null, null), null);
});

test('haversineKm matches a known city pair and handles invalid input', () => {
  const km = haversineKm(CHENNAI, BENGALURU);
  assert.ok(km > 280 && km < 300, `Chennai-Bengaluru expected ~290 km, got ${km}`);
  assert.equal(haversineKm(CHENNAI, CHENNAI), 0);
  assert.equal(haversineKm(CHENNAI, null), null);
  assert.equal(haversineKm({ latitude: 999, longitude: 0 }, CHENNAI), null);
  // Leaflet [lat, lng] pairs work too.
  assert.ok(Math.abs(haversineKm([13.0827, 80.2707], BENGALURU) - km) < 0.001);
});

test('formatDistance renders metres, one-decimal km, and whole km', () => {
  assert.equal(formatDistance(0.45), '450 m');
  assert.equal(formatDistance(0.45, { approximate: true }), '~450 m');
  assert.equal(formatDistance(2.34, { approximate: true }), '~2.3 km');
  assert.equal(formatDistance(12.6), '13 km');
  assert.equal(formatDistance(null), '');
  assert.equal(formatDistance(-1), '');
  assert.equal(formatDistance(NaN), '');
});

test('googleMapsDirectionsUrl builds exact-pin and address links only', () => {
  assert.equal(
    googleMapsDirectionsUrl(CHENNAI),
    'https://www.google.com/maps/dir/?api=1&destination=13.0827,80.2707',
  );
  assert.ok(googleMapsDirectionsUrl('14, Rose Street').includes('destination=14%2C%20Rose%20Street'));
  assert.equal(googleMapsDirectionsUrl(null), null);
  assert.equal(googleMapsDirectionsUrl(''), null);
  assert.equal(googleMapsDirectionsUrl({ latitude: 999, longitude: 0 }), null);
});

test('googleMapsEmbedUrl is the free no-key embed, invalid points rejected', () => {
  assert.equal(
    googleMapsEmbedUrl(CHENNAI),
    'https://maps.google.com/maps?q=13.0827,80.2707&z=15&output=embed',
  );
  assert.ok(googleMapsEmbedUrl(CHENNAI, { zoom: 99 }).includes('&z=19&'));
  assert.equal(googleMapsEmbedUrl(null), null);
  assert.equal(googleMapsEmbedUrl({ latitude: 999, longitude: 0 }), null);
  // Pre-accept embed must carry only the approximate point, never exact.
  const approx = approximateCoordinates(CHENNAI.latitude, CHENNAI.longitude);
  const url = googleMapsEmbedUrl(approx, { zoom: 14 });
  assert.ok(!url.includes('13.0827,80.2707'));
});

test('public location + share safety never expose the exact pin or address', () => {
  const pickup = {
    ...CHENNAI,
    areaHint: 'North zone, near bus stand',
    pickupAddress: '14, Rose Street, North Zone',
    instructions: 'Call donor at gate',
    activeCode: 'P-ABC123',
    revokedCodes: ['P-OLD999'],
  };
  const pub = publicPickupLocation(pickup);
  assert.equal(pub.exactVisible, false);
  assert.equal(pub.latitude, null);
  assert.equal(pub.longitude, null);
  assert.equal(pub.areaHint, 'North zone, near bus stand');
  assert.ok(pub.approximate);
  assert.notEqual(pub.approximate.latitude, CHENNAI.latitude);

  assert.equal(isShareSafeText('Blankets · Area: North zone, near bus stand', pickup), true);
  assert.equal(isShareSafeText('Meet at 14, Rose Street, North Zone', pickup), false);
  assert.equal(isShareSafeText('Pin: 13.0827, 80.2707', pickup), false);
  assert.equal(isShareSafeText('Lat 13.082700', pickup), false);
  assert.equal(isShareSafeText('Code P-ABC123', pickup), false);
  assert.equal(isShareSafeText('Old code P-OLD999', pickup), false);
  assert.equal(isShareSafeText('Call donor at gate', pickup), false);
  assert.equal(isShareSafeText('', pickup), true);
});

test('approximateDistanceKm measures to the fuzzy area, not the exact pin', () => {
  const pickup = { ...CHENNAI, areaHint: 'North zone' };
  const from = { latitude: 13.1, longitude: 80.29 };
  const approxKm = approximateDistanceKm(from, pickup);
  const exactKm = haversineKm(from, CHENNAI);
  assert.ok(approxKm !== null && approxKm > 0);
  assert.notEqual(approxKm, exactKm);
  assert.ok(Math.abs(approxKm - exactKm) < 1);
  assert.equal(approximateDistanceKm(null, pickup), null);
  assert.equal(approximateDistanceKm(from, { areaHint: 'No pin' }), null);
});
