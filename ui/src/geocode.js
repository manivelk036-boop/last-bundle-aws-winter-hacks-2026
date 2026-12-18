// Place search via OpenStreetMap Nominatim (free, no API key).
// Usage policy: max ~1 request/second, results cached, attribution shown.
// Callers debounce input and never fire per-keystroke autocomplete bursts.
import { validateCoordinates } from './geo.js';

export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
export const NOMINATIM_ATTRIBUTION = 'Search © OpenStreetMap contributors (Nominatim)';

export function buildNominatimUrl(query, { limit = 5 } = {}) {
  const q = String(query ?? '').trim();
  if (q.length < 3) return null;
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: String(Math.max(1, Math.min(8, limit))),
    addressdetails: '0',
  });
  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`;
}

export function parseNominatimResults(payload) {
  if (!Array.isArray(payload)) return [];
  const seen = new Set();
  const results = [];
  for (const item of payload) {
    const check = validateCoordinates(item?.lat, item?.lon);
    const label = String(item?.display_name ?? '').trim();
    if (!check.ok || !label) continue;
    const key = `${check.latitude},${check.longitude}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      id: String(item.place_id ?? key),
      label,
      shortLabel: label.split(',').slice(0, 3).join(',').trim(),
      latitude: check.latitude,
      longitude: check.longitude,
      type: String(item.type ?? ''),
    });
  }
  return results;
}

const cache = new Map();
let lastRequestAt = 0;

export async function searchPlaces(query, { fetchImpl = globalThis.fetch, signal } = {}) {
  const url = buildNominatimUrl(query);
  if (!url) return { ok: true, results: [] };
  const cacheKey = url;
  if (cache.has(cacheKey)) return { ok: true, results: cache.get(cacheKey), cached: true };
  if (typeof fetchImpl !== 'function') {
    return { ok: false, results: [], error: 'Search is not available right now — click the map to place the pin.' };
  }
  // Respect Nominatim's ~1 req/sec policy.
  const wait = Math.max(0, 1100 - (Date.now() - lastRequestAt));
  if (wait > 0) await new Promise((resolve) => { setTimeout(resolve, wait); });
  lastRequestAt = Date.now();
  try {
    const response = await fetchImpl(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (response.status === 429) {
      return { ok: false, results: [], error: 'Search is busy — wait 10 seconds and try again, or click the map.' };
    }
    if (!response.ok) {
      return { ok: false, results: [], error: 'Place search did not work — click the map to place the pin.' };
    }
    const results = parseNominatimResults(await response.json());
    cache.set(cacheKey, results);
    return { ok: true, results };
  } catch (error) {
    if (error?.name === 'AbortError') return { ok: true, results: [], aborted: true };
    return { ok: false, results: [], error: 'Search could not be reached — check your connection, or click the map to place the pin.' };
  }
}
