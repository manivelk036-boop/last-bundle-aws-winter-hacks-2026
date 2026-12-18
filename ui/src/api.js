// Optional backend sync client for the real workspace.
//
// The workspace is local-first: with no API base URL configured it runs
// entirely on this device (status "local"). When a base URL is configured
// the coordinator can test the connection (GET {base}/api/health) and sync
// pickups (POST {base}/api/workspace/pickups, a JSON array; GET returns the
// server's redacted view). Status is only ever "connected" after a real
// successful response — never assumed from configuration alone.

import { loadSession, roleHeaderValue } from './auth.js';

export const API_BASE_STORAGE_KEY = 'lastbundle-api-base-url';
export const API_TOKEN_STORAGE_KEY = 'lastbundle-api-token';
export const DEFAULT_TIMEOUT_MS = 8000;

export const API_STATUS = {
  LOCAL: 'local',
  CONFIGURED: 'configured',
  CHECKING: 'checking',
  CONNECTED: 'connected',
  OFFLINE: 'offline',
};

// '' = not configured (local mode). null = invalid input.
export function normalizeApiBaseUrl(input) {
  const text = String(input ?? '').trim();
  if (!text) return '';
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path === '/' ? '' : path}`;
}

export function apiUrl(baseUrl, path) {
  const base = normalizeApiBaseUrl(baseUrl);
  if (!base) return null;
  const suffix = String(path || '').startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadApiConfig(storage = defaultStorage()) {
  try {
    return {
      baseUrl: normalizeApiBaseUrl(storage?.getItem(API_BASE_STORAGE_KEY)) || '',
      token: String(storage?.getItem(API_TOKEN_STORAGE_KEY) ?? ''),
    };
  } catch {
    return { baseUrl: '', token: '' };
  }
}

export function saveApiConfig(config, storage = defaultStorage()) {
  const baseUrl = normalizeApiBaseUrl(config?.baseUrl);
  if (baseUrl === null) {
    return { ok: false, error: 'The API URL is invalid — enter it like https://example.com.' };
  }
  const token = String(config?.token ?? '').trim();
  try {
    if (baseUrl) storage?.setItem(API_BASE_STORAGE_KEY, baseUrl);
    else storage?.removeItem(API_BASE_STORAGE_KEY);
    if (token) storage?.setItem(API_TOKEN_STORAGE_KEY, token);
    else storage?.removeItem(API_TOKEN_STORAGE_KEY);
  } catch {
    // Storage blocked: config still applies for this session.
  }
  return { ok: true, baseUrl, token };
}

export function describeApiStatus(status, baseUrl = '') {
  switch (status) {
    case API_STATUS.CONNECTED:
      return { label: 'Connected', detail: baseUrl ? `Backend connected: ${baseUrl}` : 'Backend connected.' };
    case API_STATUS.OFFLINE:
      return { label: 'Offline', detail: 'The backend could not be reached. Your data stays safe on this device.' };
    case API_STATUS.CHECKING:
      return { label: 'Checking…', detail: 'Checking the backend…' };
    case API_STATUS.CONFIGURED:
      return { label: 'Configured · not tested', detail: 'API URL saved. Test the connection to confirm it.' };
    case API_STATUS.LOCAL:
    default:
      return { label: 'Local', detail: 'Data is saved on this device. Enter an API URL to enable backend sync.' };
  }
}

async function fetchWithTimeout(url, options, { fetchImpl, timeoutMs }) {
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') throw new Error('fetch unavailable');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    return await doFetch(url, { ...options, signal: controller?.signal });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// Every backend call carries the signed-in role (X-LastBundle-Role:
// COORDINATOR / VOLUNTEER / DONOR) from the local session, so the backend
// can apply the same permission matrix the UI shows. An explicit `role`
// option wins (tests, future Cognito claims); no session = no header.
export function roleHeaders(role) {
  const value = roleHeaderValue(role ?? loadSession()?.role);
  return value ? { 'X-LastBundle-Role': value } : {};
}

function authHeaders(token, role) {
  return {
    ...(token ? { 'X-Workspace-Token': token } : {}),
    ...roleHeaders(role),
  };
}

// GET {base}/api/health. Resolves to a status object; never throws and
// never reports connected without a 2xx response.
export async function checkApiHealth(baseUrl, { fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, role } = {}) {
  const url = apiUrl(baseUrl, '/api/health');
  if (!url) return { ok: false, status: API_STATUS.LOCAL, error: 'No API URL is configured.' };
  try {
    const response = await fetchWithTimeout(url, { method: 'GET', headers: { ...roleHeaders(role) } }, { fetchImpl, timeoutMs });
    const body = await readJson(response);
    if (!response.ok) {
      return {
        ok: false, status: API_STATUS.OFFLINE, httpStatus: response.status,
        error: `The backend returned ${response.status}. Check that the URL is correct.`,
      };
    }
    return {
      ok: true, status: API_STATUS.CONNECTED, httpStatus: response.status,
      service: body?.service ?? null, serverTime: body?.serverTime ?? null,
    };
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    return {
      ok: false, status: API_STATUS.OFFLINE,
      error: timedOut
        ? 'The backend did not respond (timeout). Check the URL and network.'
        : 'The backend could not be reached. Check the URL and that the server is running.',
    };
  }
}

// POST {base}/api/workspace/pickups with the pickups array. This sends the
// full pickup records (including exact address/pin) to the coordinator's
// own configured backend — the UI warns about that before syncing. The
// server only ever returns the redacted view.
export async function syncPickupsToApi(baseUrl, pickups, { token = '', fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, role } = {}) {
  const url = apiUrl(baseUrl, '/api/workspace/pickups');
  if (!url) return { ok: false, status: API_STATUS.LOCAL, error: 'No API URL is configured — local mode.' };
  const list = Array.isArray(pickups) ? pickups : [];
  try {
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(token, role) },
      body: JSON.stringify(list),
    }, { fetchImpl, timeoutMs });
    const body = await readJson(response);
    if (!response.ok) {
      return {
        ok: false, status: API_STATUS.OFFLINE, httpStatus: response.status,
        error: response.status === 401 || response.status === 403
          ? 'The backend rejected the token. Check the sync token.'
          : `Sync failed (backend ${response.status}). Your data stays safe locally.`,
      };
    }
    return {
      ok: true, status: API_STATUS.CONNECTED, httpStatus: response.status,
      syncedCount: Array.isArray(body?.pickups) ? body.pickups.length : list.length,
      pickups: Array.isArray(body?.pickups) ? body.pickups : [],
      syncedAt: Date.now(),
    };
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    return {
      ok: false, status: API_STATUS.OFFLINE,
      error: timedOut
        ? 'Sync timed out. Your data stays safe locally; try again later.'
        : 'The backend could not be reached, so nothing synced. Your data stays safe locally.',
    };
  }
}

// GET {base}/api/workspace/pickups — the server's redacted view (area hint
// + approximate coordinates only). Used to verify what the backend holds;
// it never replaces local exact data.
export async function fetchPickupsFromApi(baseUrl, { token = '', fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, role } = {}) {
  const url = apiUrl(baseUrl, '/api/workspace/pickups');
  if (!url) return { ok: false, status: API_STATUS.LOCAL, error: 'No API URL is configured — local mode.', pickups: [] };
  try {
    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: { ...authHeaders(token, role) },
    }, { fetchImpl, timeoutMs });
    const body = await readJson(response);
    if (!response.ok) {
      return {
        ok: false, status: API_STATUS.OFFLINE, httpStatus: response.status, pickups: [],
        error: `The backend returned ${response.status}.`,
      };
    }
    return {
      ok: true, status: API_STATUS.CONNECTED, httpStatus: response.status,
      pickups: Array.isArray(body?.pickups) ? body.pickups : [],
    };
  } catch {
    return {
      ok: false, status: API_STATUS.OFFLINE, pickups: [],
      error: 'The backend could not be reached.',
    };
  }
}

// POST {base}/api/workspace/records — permanent order/audit records.
// Whitelisted fields only: exact addresses and codes never leave in a
// record. Offline/failed sync keeps the queue for retry.
export async function syncRecordsToApi(baseUrl, records, { token = '', fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, role } = {}) {
  const url = apiUrl(baseUrl, '/api/workspace/records');
  if (!url) return { ok: false, status: API_STATUS.LOCAL, error: 'No API URL is configured — records stay in the local database.' };
  const list = (Array.isArray(records) ? records : []).map((r) => ({
    id: r.id, type: r.type, pickupId: r.pickupId, itemName: r.itemName,
    category: r.category, status: r.status, volunteerId: r.volunteerId,
    volunteerName: r.volunteerName, donorName: r.donorName, by: r.by,
    at: r.at, sample: Boolean(r.sample),
  }));
  try {
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(token, role) },
      body: JSON.stringify({ records: list }),
    }, { fetchImpl, timeoutMs });
    const body = await readJson(response);
    if (!response.ok) {
      return { ok: false, status: API_STATUS.OFFLINE, httpStatus: response.status,
        error: `Records sync failed (backend ${response.status}). Records stay queued locally.` };
    }
    return { ok: true, status: API_STATUS.CONNECTED, httpStatus: response.status,
      syncedCount: body?.stored ?? body?.count ?? list.length, syncedAt: Date.now() };
  } catch {
    return { ok: false, status: API_STATUS.OFFLINE,
      error: 'The backend could not be reached. Records stay queued locally for retry.' };
  }
}
