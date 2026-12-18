import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  approximateCoordinates,
  googleMapsDirectionsUrl,
  googleMapsEmbedUrl,
  normalizeCoordinates,
  pickupCoordinates,
  validateCoordinates,
} from './geo.js';
import { NOMINATIM_ATTRIBUTION, searchPlaces } from './geocode.js';

// Leaflet + OpenStreetMap default (bundled via npm, no CDN, no API key),
// Satellite secondary, plus a free Google Maps *embed* toggle (iframe,
// no key/billing — Google's JS API needs both, so it is never loaded).
// Privacy: Google embed gets the approximate point before acceptance,
// exact only for coordinator / after acceptance. Embed limit: single
// Google marker, no custom pins/circle — OSM keeps those.

export const STATUS_PIN_COLORS = {
  READY: '#E9A94E',
  NEEDS_ATTENTION: '#DC2626',
  AWAITING_ACCEPTANCE: '#2563EB',
  ACCEPTED: '#22724C',
  COMPLETED: '#6B7A6F',
};

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const SATELLITE_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SATELLITE_ATTRIBUTION = 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function pinIcon({ color, atRisk = false, selected = false }) {
  return L.divIcon({
    className: 'rw-pin-wrap',
    html: `<span class="rw-pin${atRisk ? ' is-atrisk' : ''}${selected ? ' is-selected' : ''}" style="--pin:${color}"><span class="rw-pin-dot"></span></span>`,
    iconSize: [30, 38],
    iconAnchor: [15, 36],
    popupAnchor: [0, -34],
  });
}

function approxIcon() {
  return L.divIcon({
    className: 'rw-pin-wrap',
    html: '<span class="rw-approx-dot" aria-hidden="true"></span>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

// Creates the Leaflet map once per mount and removes it on unmount.
// Returns refs to the map and a layer group callers redraw into.
function useBaseMap(containerRef, { center = DEFAULT_MAP_CENTER, zoom = DEFAULT_MAP_ZOOM } = {}) {
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [tileError, setTileError] = useState(false);
  const [tilesLoaded, setTilesLoaded] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [mode, setModeState] = useState('osm'); // 'osm' | 'satellite' | 'google'
  const tileLayersRef = useRef(null);
  const initialRef = useRef({ center, zoom });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const { center: initialCenter, zoom: initialZoom } = initialRef.current;
    const map = L.map(containerRef.current, {
      center: [initialCenter.latitude, initialCenter.longitude],
      zoom: initialZoom,
      // Zoom lives bottom-right so it never overlaps the place search
      // (top-left, above the map) or the map-type toggle.
      zoomControl: false,
      scrollWheelZoom: true,
      worldCopyJump: true,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const street = L.tileLayer(OSM_TILE_URL, { attribution: OSM_ATTRIBUTION, maxZoom: 19, maxNativeZoom: 19 });
    const satellite = L.tileLayer(SATELLITE_TILE_URL, { attribution: SATELLITE_ATTRIBUTION, maxZoom: 18 });
    street.addTo(map);
    tileLayersRef.current = { street, satellite };
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
    let errors = 0;
    let autoRetries = 0;
    let retryTimer = null;
    const reloadActiveTiles = () => {
      const active = map.hasLayer(satellite) ? satellite : street;
      if (map.hasLayer(active)) map.removeLayer(active);
      window.setTimeout(() => { active.addTo(map); map.invalidateSize(); }, 60);
    };
    const onTileError = () => {
      errors += 1;
      if (errors < 4) return;
      // Auto-retry twice with backoff before showing the offline fallback,
      // so a brief network blip never leaves grey tiles on screen.
      if (autoRetries < 2) {
        autoRetries += 1;
        errors = 0;
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(reloadActiveTiles, autoRetries * 1500);
      } else {
        setTileError(true);
      }
    };
    const onTileLoad = () => { errors = 0; autoRetries = 0; setTileError(false); setTilesLoaded(true); };
    street.on('tileerror', onTileError); satellite.on('tileerror', onTileError);
    street.on('tileload', onTileLoad); satellite.on('tileload', onTileLoad);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    // Container may have been hidden/animating on first paint, or resized
    // by the preview viewer / phone rotation. Keep Leaflet's size in sync.
    const syncSize = () => {
      // Only sync when the container actually has size (hidden tab / Google
      // mode reports 0, and Leaflet would cache a wrong size).
      const el = containerRef.current;
      if (el && el.clientWidth > 0 && el.clientHeight > 0) map.invalidateSize();
    };
    const timers = [0, 60, 300, 900].map((ms) => window.setTimeout(syncSize, ms));
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncSize);
      observer.observe(containerRef.current);
    }
    let intersection = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersection = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          window.setTimeout(syncSize, 60);
        }
      });
      intersection.observe(containerRef.current);
    }
    const onVisibility = () => { if (!document.hidden) window.setTimeout(syncSize, 60); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', syncSize);
    window.addEventListener('orientationchange', syncSize);
    const loadTimer = window.setTimeout(() => {
      setTilesLoaded((loaded) => { if (!loaded) setTileError(true); return loaded; });
    }, 8000);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.clearTimeout(loadTimer);
      window.clearTimeout(retryTimer);
      observer?.disconnect();
      intersection?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('orientationchange', syncSize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [containerRef]);

  useEffect(() => {
    const timer = window.setTimeout(() => mapRef.current?.invalidateSize(), 80);
    return () => window.clearTimeout(timer);
  }, [expanded, mode]);

  function setMode(next) {
    setModeState(next);
    const map = mapRef.current;
    const layers = tileLayersRef.current;
    if (!map || !layers || next === 'google') return;
    const wanted = next === 'satellite' ? layers.satellite : layers.street;
    const other = next === 'satellite' ? layers.street : layers.satellite;
    if (map.hasLayer(other)) map.removeLayer(other);
    if (!map.hasLayer(wanted)) wanted.addTo(map);
  }

  function retryTiles() {
    const map = mapRef.current;
    const layers = tileLayersRef.current;
    setTileError(false);
    setTilesLoaded(false);
    setRetryCount((count) => count + 1);
    if (!map || !layers) return;
    const active = mode === 'satellite' ? layers.satellite : layers.street;
    if (map.hasLayer(active)) map.removeLayer(active);
    window.setTimeout(() => { active.addTo(map); map.invalidateSize(); }, 60);
    window.setTimeout(() => {
      setTilesLoaded((loaded) => { if (!loaded) setTileError(true); return loaded; });
    }, 8000);
  }

  function locateMe(onFound) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      mapRef.current?.setView([point.latitude, point.longitude], Math.max(mapRef.current.getZoom(), 15));
      if (layerRef.current) {
        L.circleMarker([point.latitude, point.longitude], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 })
          .addTo(layerRef.current).bindPopup('You are here').openPopup();
      }
      onFound?.(point);
    }, () => {}, { enableHighAccuracy: true, timeout: 10000 });
  }

  return { mapRef, layerRef, tileError, tilesLoaded, retryTiles, retryCount, expanded, setExpanded, locateMe, mode, setMode };
}

// Wrapper: OSM | Satellite | Google toggle + expand/locate + offline
// fallback. googlePoint must already be privacy-safe (approx pre-accept).
function MapShell({ className, containerRef, base, label, onLocate, googlePoint, googleZoom = 15, googleNote }) {
  const [googleLoaded, setGoogleLoaded] = useState(false);
  const [googleTimedOut, setGoogleTimedOut] = useState(false);
  const [googleRetry, setGoogleRetry] = useState(0);
  const googleUrl = googleMapsEmbedUrl(googlePoint, { zoom: googleZoom });
  const fallbackPoint = normalizeCoordinates(googlePoint) || DEFAULT_MAP_CENTER;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${fallbackPoint.latitude}&mlon=${fallbackPoint.longitude}#map=${googleZoom}/${fallbackPoint.latitude}/${fallbackPoint.longitude}`;
  const googleOpenUrl = googleMapsDirectionsUrl(fallbackPoint);
  useEffect(() => {
    setGoogleLoaded(false);
    setGoogleTimedOut(false);
    if (base.mode !== 'google') return undefined;
    const timer = window.setTimeout(() => setGoogleTimedOut(true), 8000);
    return () => window.clearTimeout(timer);
  }, [base.mode, googleUrl, googleRetry]);
  const isGoogle = base.mode === 'google' && googleUrl;
  const modes = [
    ['osm', 'OpenStreetMap'],
    ['satellite', 'Satellite'],
    ['google', 'Google Map'],
  ];
  return (
    <div className={`rw-map-wrap${base.expanded ? ' is-expanded' : ''}`}>
      <div className="rw-map-toggle" role="group" aria-label="Map type">
        {modes.map(([value, text]) => (
          <button
            key={value} type="button"
            className={`rw-map-toggle-btn${base.mode === value ? ' is-active' : ''}`}
            aria-pressed={base.mode === value}
            disabled={value === 'google' && !googleUrl}
            onClick={() => base.setMode(value)}
          >
            {text}
          </button>
        ))}
      </div>
      <div
        ref={containerRef} className={`rw-map ${className}`}
        aria-label={label} hidden={Boolean(isGoogle)}
      />
      {isGoogle && (
        <>
          <iframe
            key={`${googleUrl}-${googleRetry}`}
            className={`rw-map rw-google-frame ${className}`}
            title={`${label} — Google Map`}
            src={googleUrl}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
            onLoad={() => { setGoogleLoaded(true); setGoogleTimedOut(false); }}
          />
          {googleTimedOut && !googleLoaded && (
            <div className="rw-map-fallback" role="status">
              <strong>Google Map is taking too long to load.</strong>
              <span>Your viewer or network may be blocking embedded maps. The OpenStreetMap view works without an API key.</span>
              <span className="rw-map-fallback-actions">
                <button type="button" onClick={() => setGoogleRetry((count) => count + 1)}>Retry Google Map</button>
                <button type="button" onClick={() => base.setMode('osm')}>Use OpenStreetMap</button>
                <a href={osmUrl} target="_blank" rel="noreferrer">Open in OpenStreetMap</a>
                {googleOpenUrl && <a href={googleOpenUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}
              </span>
            </div>
          )}
          <p className="rw-map-note rw-google-note">
            {googleNote || 'Google Map embed (free, no API key). Internet is required; only one Google pin is shown — the colour pins and area circle are on OpenStreetMap.'}
          </p>
        </>
      )}
      {!isGoogle && (
        <div className="rw-map-tools">
          <button type="button" className="rw-map-tool" onClick={() => base.locateMe(onLocate)} title="My location">◎ Locate</button>
          <button type="button" className="rw-map-tool" onClick={() => base.setExpanded(!base.expanded)} title="Larger map">
            {base.expanded ? '✕ Close' : '⛶ Expand'}
          </button>
        </div>
      )}
      {!isGoogle && !base.tilesLoaded && !base.tileError && (
        <p className="rw-map-loading" role="status">Loading live map…</p>
      )}
      {base.tileError && !isGoogle && (
        <div className="rw-map-offline" role="status">
          <strong>Live map tiles could not load.</strong>
          <span>Check your internet connection, or open this area in a maps app. Pin and area details are still below.</span>
          <span className="rw-map-fallback-actions">
            <button type="button" onClick={base.retryTiles}>Retry map</button>
            <a href={osmUrl} target="_blank" rel="noreferrer">Open in OpenStreetMap</a>
            {googleOpenUrl && <a href={googleOpenUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}
          </span>
        </div>
      )}
    </div>
  );
}

// Frame every pin: fitBounds with 40px padding, never zooming past 15.
// With no pins the map sits on Chennai (13.0827, 80.2707) at zoom 12.
export function fitToPoints(map, points, maxZoom = 15) {
  if (!map) return;
  map.invalidateSize();
  if (!points || points.length === 0) {
    map.setView([DEFAULT_MAP_CENTER.latitude, DEFAULT_MAP_CENTER.longitude], DEFAULT_MAP_ZOOM);
    return;
  }
  map.fitBounds(
    L.latLngBounds(points.map((p) => [p.latitude, p.longitude])),
    { padding: [40, 40], maxZoom },
  );
}


// Place search (OpenStreetMap Nominatim, free/no key). Debounced 700ms,
// cached + rate-limited in geocode.js; failure never blocks manual pinning.
export function PlaceSearch({ onPick, placeholder = 'Search for a place — Egmore, Madurai, London…' }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) { setResults([]); setMessage(''); return undefined; }
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      const outcome = await searchPlaces(q, { signal: controller.signal });
      setBusy(false);
      if (outcome.aborted) return;
      setResults(outcome.results);
      setMessage(outcome.ok
        ? (outcome.results.length ? '' : 'That place was not found — check the spelling, or click the map.')
        : outcome.error);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div className="rw-place-search">
      <label>
        <span className="rw-map-label">Real-world place search (OpenStreetMap)</span>
        <input
          value={query}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {busy && <p className="rw-map-note" role="status">Searching for the place…</p>}
      {results.length > 0 && (
        <ul className="rw-place-results">
          {results.map((result) => (
            <li key={result.id}>
              <button
                type="button"
                onClick={() => { onPick(result); setResults([]); setQuery(result.shortLabel); setMessage(''); }}
              >
                <strong>{result.shortLabel}</strong>
                <span>{result.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && <p className="rw-map-note" role="status">{message}</p>}
      <p className="rw-map-attribution">{NOMINATIM_ATTRIBUTION} · Map © OpenStreetMap contributors</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// (a) Pin picker for the create-pickup form. latitude/longitude are the
// form's string fields; onChange receives the next pair of strings.
// ---------------------------------------------------------------------------
export function PinPicker({ latitude, longitude, onChange }) {
  const containerRef = useRef(null);
  const base = useBaseMap(containerRef);
  const { mapRef, layerRef } = base;
  const [geoMessage, setGeoMessage] = useState('');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const suppressPanRef = useRef(false);

  const point = normalizeCoordinates({ latitude, longitude });

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    const handleClick = (event) => {
      suppressPanRef.current = true;
      onChangeRef.current({
        latitude: event.latlng.lat.toFixed(6),
        longitude: event.latlng.lng.toFixed(6),
      });
      setGeoMessage('Pin placed. Drag it to adjust.');
    };
    map.on('click', handleClick);
    return () => map.off('click', handleClick);
  }, [mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!point) return;
    const marker = L.marker([point.latitude, point.longitude], {
      icon: pinIcon({ color: '#14442D', selected: true }),
      draggable: true,
      title: 'Exact pickup pin (private)',
    }).addTo(layer);
    marker.on('dragend', () => {
      const { lat, lng } = marker.getLatLng();
      suppressPanRef.current = true;
      onChangeRef.current({ latitude: lat.toFixed(6), longitude: lng.toFixed(6) });
    });
    if (suppressPanRef.current) {
      suppressPanRef.current = false;
    } else {
      map.setView([point.latitude, point.longitude], Math.max(map.getZoom(), 14));
    }
    // point is derived from latitude/longitude strings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latitude, longitude, mapRef, layerRef]);

  function useMyLocation() {
    if (!navigator.geolocation) {
      setGeoMessage('Location is not available in this browser. Click the map to place the pin.');
      return;
    }
    setGeoMessage('Getting your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChange({
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
        });
        setGeoMessage('Your location is pinned. Drag it to the pickup spot.');
      },
      () => setGeoMessage('Location permission was not granted. Click the map to place the pin, or type the coordinates.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const halfPin = (String(latitude).trim() === '') !== (String(longitude).trim() === '');
  const invalidPin = !halfPin && String(latitude).trim() !== ''
    && !validateCoordinates(latitude, longitude).ok;

  return (
    <div className="rw-map-field">
      <span className="rw-map-label">
        Exact map pin (optional) — privacy shield
      </span>
      <p className="rw-map-hint">
        Click the map to place the pin. The exact pin is shown only to the
        volunteer who accepts; before that, only an approximate ~500 m area is visible.
      </p>
      <PlaceSearch onPick={(place) => {
        onChange({ latitude: place.latitude.toFixed(6), longitude: place.longitude.toFixed(6) });
        setGeoMessage(`${place.shortLabel} — pin placed. Drag it to the exact spot.`);
      }} />
      <MapShell
        className="rw-map-picker" containerRef={containerRef} base={base} label="Pickup pin map"
        googlePoint={point || DEFAULT_MAP_CENTER} googleZoom={point ? 15 : DEFAULT_MAP_ZOOM}
        googleNote="Google Map is for viewing only — click OpenStreetMap to place the pin. Free embed, no API key, internet required."
      />
      <div className="rw-map-controls">
        <button type="button" className="rw-btn rw-btn-small" onClick={useMyLocation}>
          Use my location
        </button>
        <button
          type="button" className="rw-btn rw-btn-small rw-btn-ghost"
          disabled={!latitude && !longitude}
          onClick={() => { onChange({ latitude: '', longitude: '' }); setGeoMessage('Pin cleared.'); }}
        >
          Clear pin
        </button>
      </div>
      <div className="rw-form-row">
        <label>
          Latitude
          <input
            value={latitude} inputMode="decimal" placeholder="13.082700"
            onChange={(e) => onChange({ latitude: e.target.value, longitude })}
          />
        </label>
        <label>
          Longitude
          <input
            value={longitude} inputMode="decimal" placeholder="80.270700"
            onChange={(e) => onChange({ latitude, longitude: e.target.value })}
          />
        </label>
      </div>
      {halfPin && <p className="rw-map-error">Enter both latitude and longitude, or leave both empty.</p>}
      {invalidPin && <p className="rw-map-error">Those coordinates are invalid — latitude -90 to 90, longitude -180 to 180.</p>}
      {geoMessage && <p className="rw-map-note" role="status">{geoMessage}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// (b) Coordinator desk map: every pinned pickup, status-coloured, at-risk
// highlighted. Clicking a marker selects the pickup (and opens a summary).
// ---------------------------------------------------------------------------
export function DeskMap({ pickups, atRiskIds = [], selectedId = '', onSelect, statusLabels = {} }) {
  const containerRef = useRef(null);
  const base = useBaseMap(containerRef);
  const { mapRef, layerRef } = base;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const pinned = pickups
    .map((pickup) => ({ pickup, point: pickupCoordinates(pickup) }))
    .filter((entry) => entry.point);
  const signature = pinned
    .map(({ pickup, point }) => `${pickup.id}:${pickup.status}:${point.latitude},${point.longitude}:${atRiskIds.includes(pickup.id) ? 1 : 0}:${selectedId === pickup.id ? 1 : 0}`)
    .join('|');

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    for (const { pickup, point } of pinned) {
      const atRisk = atRiskIds.includes(pickup.id);
      const marker = L.marker([point.latitude, point.longitude], {
        icon: pinIcon({
          color: STATUS_PIN_COLORS[pickup.status] || '#14442D',
          atRisk,
          selected: selectedId === pickup.id,
        }),
        title: pickup.itemName,
        riseOnHover: true,
        zIndexOffset: selectedId === pickup.id ? 1000 : atRisk ? 500 : 0,
      }).addTo(layer);
      marker.bindPopup(
        `<strong>${escapeHtml(pickup.itemName)}</strong><br>`
        + `${escapeHtml(pickup.quantity)} ${escapeHtml(pickup.unit)} · ${escapeHtml(pickup.areaHint)}<br>`
        + `${escapeHtml(statusLabels[pickup.status] || pickup.status)}${atRisk ? ' · <strong>At-risk</strong>' : ''}`,
      );
      marker.bindTooltip(escapeHtml(pickup.itemName), { permanent: true, direction: 'top', offset: [0, -36], className: 'rw-pin-label' });
      marker.on('click', () => onSelectRef.current?.(pickup.id));
    }
    fitToPoints(map, pinned.map((entry) => entry.point));
    // Redraw only when the pinned set/status/selection actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, mapRef, layerRef]);

  return (
    <div className="rw-map-field">
      <PlaceSearch
        placeholder="Map search — type any town or place…"
        onPick={(place) => mapRef.current?.setView([place.latitude, place.longitude], 14)}
      />
      <MapShell
        className="rw-map-desk" containerRef={containerRef} base={base} label="All pickups map"
        googlePoint={(pinned.find((entry) => entry.pickup.id === selectedId) || pinned[0])?.point || DEFAULT_MAP_CENTER}
        googleZoom={pinned.length ? 14 : DEFAULT_MAP_ZOOM}
        googleNote="Google Map shows only the selected or first pickup pin (embed limit). See all colour pins on OpenStreetMap. Free embed, no API key."
      />
      <div className="rw-map-legend" aria-label="Map legend">
        {Object.entries(STATUS_PIN_COLORS).map(([status, color]) => (
          <span key={status}>
            <span className="rw-legend-dot" style={{ background: color }} />
            {statusLabels[status] || status}
          </span>
        ))}
        <span><span className="rw-legend-ring" /> At-risk</span>
      </div>
      <p className="rw-map-note">
        {pinned.length === 0
          ? 'No pickups have a map pin yet. Next step: create a pickup and click the pin-picker map (or search a place) — the pin will appear here. The map is centred on Chennai until then.'
          : `${pinned.length} / ${pickups.length} pickups are on the map. Click a pin to open that pickup.`}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// (c) Volunteer privacy map. Before acceptance: approximate circle only —
// the exact pin is never drawn. After acceptance: exact pin + directions.
// ---------------------------------------------------------------------------
export function VolunteerPickupMap({ pickup, accepted }) {
  const containerRef = useRef(null);
  const exact = pickupCoordinates(pickup);
  const approx = exact ? approximateCoordinates(exact.latitude, exact.longitude) : null;
  const centre = accepted ? exact : approx;
  const base = useBaseMap(containerRef, {
    center: centre || DEFAULT_MAP_CENTER,
    zoom: accepted ? 15 : 14,
  });
  const { mapRef, layerRef } = base;
  const signature = `${pickup.id}:${accepted ? 'exact' : 'approx'}:${exact?.latitude ?? ''},${exact?.longitude ?? ''}`;

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !exact) return;
    layer.clearLayers();
    if (accepted) {
      L.marker([exact.latitude, exact.longitude], {
        icon: pinIcon({ color: STATUS_PIN_COLORS.ACCEPTED, selected: true }),
        title: pickup.itemName,
      }).addTo(layer).bindPopup(
        `<strong>${escapeHtml(pickup.itemName)}</strong><br>${escapeHtml(pickup.pickupAddress || pickup.areaHint)}`,
      );
      map.setView([exact.latitude, exact.longitude], 15);
    } else if (approx) {
      L.circle([approx.latitude, approx.longitude], {
        radius: approx.radiusMeters,
        color: '#B45309',
        weight: 2,
        fillColor: '#F5C97B',
        fillOpacity: 0.28,
      }).addTo(layer);
      L.marker([approx.latitude, approx.longitude], { icon: approxIcon() })
        .addTo(layer)
        .bindPopup('Approximate area — the exact address and pin are shown only after acceptance.');
      map.setView([approx.latitude, approx.longitude], 14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, mapRef, layerRef]);

  if (!exact) {
    const directions = accepted ? googleMapsDirectionsUrl(pickup.pickupAddress) : null;
    return (
      <div className="rw-map-field">
        <p className="rw-map-note">
          This pickup has no map pin — use the area hint{accepted ? ' and exact address' : ''}.
        </p>
        {directions && (
          <a className="rw-btn rw-btn-small rw-directions" href={directions} target="_blank" rel="noreferrer">
            Google Maps directions →
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="rw-map-field">
      <MapShell
        className="rw-map-volunteer" containerRef={containerRef} base={base}
        label={accepted ? 'Exact pickup location map' : 'Approximate pickup area map'}
        googlePoint={accepted ? exact : approx} googleZoom={accepted ? 15 : 14}
        googleNote={accepted
          ? 'Google Map exact pin — shown only after acceptance. Free embed, no API key, internet required.'
          : 'Google Map shows only the approximate area pin — the exact pin appears after acceptance. Free embed, no API key.'}
      />
      <p className="rw-map-note">
        {accepted
          ? 'Exact pin — visible to you because you accepted. Do not share it with anyone else.'
          : 'Approximate area only (~500 m). The exact pin is shown after acceptance.'}
      </p>
      {accepted && (
        <a
          className="rw-btn rw-btn-small rw-directions"
          href={googleMapsDirectionsUrl(exact)}
          target="_blank" rel="noreferrer"
        >
          Google Maps directions →
        </a>
      )}
    </div>
  );
}
