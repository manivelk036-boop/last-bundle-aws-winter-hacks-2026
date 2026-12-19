import test from 'node:test';
import assert from 'node:assert/strict';
import {
  API_STATUS,
  apiUrl,
  checkApiHealth,
  describeApiStatus,
  fetchPickupsFromApi,
  loadApiConfig,
  normalizeApiBaseUrl,
  roleHeaders,
  saveApiConfig,
  syncPickupsToApi,
} from './api.js';

const BASE = 'https://api.example.org';

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test('normalizeApiBaseUrl trims, strips trailing slash, rejects junk', () => {
  assert.equal(normalizeApiBaseUrl(''), '');
  assert.equal(normalizeApiBaseUrl(null), '');
  assert.equal(normalizeApiBaseUrl('  https://api.example.org/  '), BASE);
  assert.equal(normalizeApiBaseUrl('https://api.example.org/last-bundle/'), `${BASE}/last-bundle`);
  assert.equal(normalizeApiBaseUrl('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
  assert.equal(normalizeApiBaseUrl('api.example.org'), null);
  assert.equal(normalizeApiBaseUrl('ftp://api.example.org'), null);
  assert.equal(normalizeApiBaseUrl('https://user:pass@api.example.org'), null);
  assert.equal(apiUrl(BASE, '/api/health'), `${BASE}/api/health`);
  assert.equal(apiUrl('', '/api/health'), null);
});

test('api config persists base URL + token and clears cleanly', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadApiConfig(storage), { baseUrl: '', token: '' });
  const saved = saveApiConfig({ baseUrl: `${BASE}/`, token: ' secret ' }, storage);
  assert.equal(saved.ok, true);
  assert.deepEqual(loadApiConfig(storage), { baseUrl: BASE, token: 'secret' });
  assert.equal(saveApiConfig({ baseUrl: 'not a url' }, storage).ok, false);
  saveApiConfig({ baseUrl: '', token: '' }, storage);
  assert.deepEqual(loadApiConfig(storage), { baseUrl: '', token: '' });
});

test('status labels are honest: Local / Connected / Offline', () => {
  assert.equal(describeApiStatus(API_STATUS.LOCAL).label, 'Local');
  assert.equal(describeApiStatus(API_STATUS.CONNECTED, BASE).label, 'Connected');
  assert.equal(describeApiStatus(API_STATUS.OFFLINE).label, 'Offline');
  assert.match(describeApiStatus(API_STATUS.CONFIGURED).label, /not tested/);
});

test('health check: connected only on a real 2xx, local when unconfigured', async () => {
  let calls = 0;
  const unconfigured = await checkApiHealth('', {
    fetchImpl: async () => { calls += 1; return jsonResponse(200, {}); },
  });
  assert.equal(unconfigured.status, API_STATUS.LOCAL);
  assert.equal(calls, 0); // never touches the network in local mode

  const seen = [];
  const ok = await checkApiHealth(BASE, {
    fetchImpl: async (url, options) => {
      seen.push([url, options.method]);
      return jsonResponse(200, { status: 'ok', service: 'last-bundle', serverTime: 123 });
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.status, API_STATUS.CONNECTED);
  assert.equal(ok.service, 'last-bundle');
  assert.deepEqual(seen, [[`${BASE}/api/health`, 'GET']]);

  const bad = await checkApiHealth(BASE, { fetchImpl: async () => jsonResponse(503, {}) });
  assert.equal(bad.ok, false);
  assert.equal(bad.status, API_STATUS.OFFLINE);
  assert.equal(bad.httpStatus, 503);

  const down = await checkApiHealth(BASE, {
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(down.status, API_STATUS.OFFLINE);
});

test('health check times out instead of hanging', async () => {
  const result = await checkApiHealth(BASE, {
    timeoutMs: 20,
    fetchImpl: (url, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, API_STATUS.OFFLINE);
  assert.match(result.error, /timeout/);
});

test('sync posts the pickups array with token header; failures stay offline', async () => {
  const pickups = [{ id: 'pickup-1', itemName: 'Blanket Bundle', latitude: 13.0827, longitude: 80.2707 }];
  let request = null;
  const ok = await syncPickupsToApi(BASE, pickups, {
    token: 'secret',
    fetchImpl: async (url, options) => {
      request = { url, options };
      // Server returns only the redacted view.
      return jsonResponse(200, { pickups: [{ id: 'pickup-1', approximateLatitude: 13.084 }] });
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.status, API_STATUS.CONNECTED);
  assert.equal(ok.syncedCount, 1);
  assert.equal(request.url, `${BASE}/api/workspace/pickups`);
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['Content-Type'], 'application/json');
  assert.equal(request.options.headers['X-Workspace-Token'], 'secret');
  assert.deepEqual(JSON.parse(request.options.body), pickups);

  const unauthorized = await syncPickupsToApi(BASE, pickups, {
    fetchImpl: async () => jsonResponse(401, {}),
  });
  assert.equal(unauthorized.ok, false);
  assert.equal(unauthorized.status, API_STATUS.OFFLINE);
  assert.match(unauthorized.error, /token/);

  let called = false;
  const local = await syncPickupsToApi('', pickups, {
    fetchImpl: async () => { called = true; return jsonResponse(200, {}); },
  });
  assert.equal(local.status, API_STATUS.LOCAL);
  assert.equal(called, false);
});

test('fetch pickups reads the redacted server view', async () => {
  const ok = await fetchPickupsFromApi(BASE, {
    token: 'secret',
    fetchImpl: async (url, options) => {
      assert.equal(url, `${BASE}/api/workspace/pickups`);
      assert.equal(options.method, 'GET');
      assert.equal(options.headers['X-Workspace-Token'], 'secret');
      return jsonResponse(200, { pickups: [{ id: 'pickup-1', areaHint: 'North zone' }] });
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.pickups.length, 1);

  const down = await fetchPickupsFromApi(BASE, {
    fetchImpl: async () => { throw new Error('down'); },
  });
  assert.equal(down.ok, false);
  assert.equal(down.status, API_STATUS.OFFLINE);
  assert.deepEqual(down.pickups, []);
});

test('backend calls send the signed-in role header', async () => {
  const seen = [];
  const fetchImpl = async (url, options) => {
    seen.push(options.headers['X-LastBundle-Role']);
    return jsonResponse(200, { pickups: [] });
  };
  await checkApiHealth(BASE, { fetchImpl, role: 'coordinator' });
  await syncPickupsToApi(BASE, [], { fetchImpl, role: 'volunteer' });
  await fetchPickupsFromApi(BASE, { fetchImpl, role: 'donor' });
  assert.deepEqual(seen, ['COORDINATOR', 'VOLUNTEER', 'DONOR']);
});

test('roleHeaders is empty without a valid role', () => {
  assert.deepEqual(roleHeaders('nobody'), {});
  assert.deepEqual(roleHeaders('donor'), { 'X-LastBundle-Role': 'DONOR' });
});
