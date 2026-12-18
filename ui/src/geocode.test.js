import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNominatimUrl, parseNominatimResults, searchPlaces } from './geocode.js';

test('nominatim url needs 3+ chars and encodes query', () => {
  assert.equal(buildNominatimUrl('ab'), null);
  const url = buildNominatimUrl('Egmore, Chennai');
  assert.match(url, /^https:\/\/nominatim\.openstreetmap\.org\/search\?/);
  assert.match(url, /q=Egmore%2C\+Chennai/);
  assert.match(url, /format=jsonv2/);
});

test('parse results validates coords, dedupes, shortens label', () => {
  const results = parseNominatimResults([
    { place_id: 1, lat: '13.0827', lon: '80.2707', display_name: 'Egmore, Chennai, Tamil Nadu, India', type: 'suburb' },
    { place_id: 2, lat: '13.0827', lon: '80.2707', display_name: 'Duplicate, Chennai, India' },
    { place_id: 3, lat: '999', lon: '80', display_name: 'Bad coords' },
    { place_id: 4, lat: '13.0', lon: '80.2', display_name: '' },
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].shortLabel, 'Egmore, Chennai, Tamil Nadu');
  assert.equal(results[0].latitude, 13.0827);
});

test('search handles rate limit and offline gracefully', async () => {
  const limited = await searchPlaces('Madurai bus stand', {
    fetchImpl: async () => ({ status: 429, ok: false, json: async () => [] }),
  });
  assert.equal(limited.ok, false);
  assert.match(limited.error, /busy/);
  const offline = await searchPlaces('Trichy junction', {
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(offline.ok, false);
  assert.match(offline.error, /click/);
});
