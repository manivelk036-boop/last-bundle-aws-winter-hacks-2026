import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  approximateCoordinates,
  googleMapsDirectionsUrl,
  normalizeCoordinates,
  pickupCoordinates,
  validateCoordinates,
} from './geo.js';

// Leaflet + OpenStreetMap, bundled via npm (no CDN). Tiles come from OSM
// with attribution always visible. Markers are divIcons, so there are no
// marker image assets to break under Vite.

export const STATUS_PIN_COLORS = {
  READY: '#E9A94E',
  NEEDS_ATTENTION: '#DC2626',
  AWAITING_ACCEPTANCE: '#2563EB',
  ACCEPTED: '#22724C',
  COMPLETED: '#6B7A6F',
};

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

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
  const initialRef = useRef({ center, zoom });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const { center: initialCenter, zoom: initialZoom } = initialRef.current;
    const map = L.map(containerRef.current, {
      center: [initialCenter.latitude, initialCenter.longitude],
      zoom: initialZoom,
      scrollWheelZoom: false, // embedded in a scrolling desk; pinch/buttons zoom
      worldCopyJump: true,
    });
    L.tileLayer(OSM_TILE_URL, { attribution: OSM_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    // Container may have been hidden/animating on first paint.
    const timer = window.setTimeout(() => map.invalidateSize(), 60);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [containerRef]);

  return { mapRef, layerRef };
}

function fitToPoints(map, points, maxZoom = 15) {
  if (!map || points.length === 0) return;
  if (points.length === 1) {
    map.setView([points[0].latitude, points[0].longitude], Math.max(map.getZoom(), 14));
    return;
  }
  map.fitBounds(
    L.latLngBounds(points.map((p) => [p.latitude, p.longitude])),
    { padding: [36, 36], maxZoom },
  );
}

// ---------------------------------------------------------------------------
// (a) Pin picker for the create-pickup form. latitude/longitude are the
// form's string fields; onChange receives the next pair of strings.
// ---------------------------------------------------------------------------
export function PinPicker({ latitude, longitude, onChange }) {
  const containerRef = useRef(null);
  const { mapRef, layerRef } = useBaseMap(containerRef);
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
      setGeoMessage('Pin set aayiduchu. Drag panni adjust pannalam.');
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
      setGeoMessage('Indha browser-la location illa. Map-la click panni pin podunga.');
      return;
    }
    setGeoMessage('Location edukkuren…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChange({
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
        });
        setGeoMessage('Unga location pin aayiduchu. Pickup spot-ku drag pannunga.');
      },
      () => setGeoMessage('Location permission kedakala. Map-la click panni pin podunga, illana coordinates type pannunga.'),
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
        Map-la click panni pin podunga. Exact pin accept pannina volunteer-ku mattum;
        adhuku munnaadi ~500 m approximate area dhaan theriyum.
      </p>
      <div ref={containerRef} className="rw-map rw-map-picker" aria-label="Pickup pin map" />
      <div className="rw-map-controls">
        <button type="button" className="rw-btn rw-btn-small" onClick={useMyLocation}>
          En location use pannu
        </button>
        <button
          type="button" className="rw-btn rw-btn-small rw-btn-ghost"
          disabled={!latitude && !longitude}
          onClick={() => { onChange({ latitude: '', longitude: '' }); setGeoMessage('Pin clear aayiduchu.'); }}
        >
          Pin clear pannu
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
      {halfPin && <p className="rw-map-error">Latitude + longitude rendu-me podunga, illana rendu-me empty vidunga.</p>}
      {invalidPin && <p className="rw-map-error">Coordinates correct illa — latitude -90–90, longitude -180–180.</p>}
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
  const { mapRef, layerRef } = useBaseMap(containerRef);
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
      }).addTo(layer);
      marker.bindPopup(
        `<strong>${escapeHtml(pickup.itemName)}</strong><br>`
        + `${escapeHtml(pickup.quantity)} ${escapeHtml(pickup.unit)} · ${escapeHtml(pickup.areaHint)}<br>`
        + `${escapeHtml(statusLabels[pickup.status] || pickup.status)}${atRisk ? ' · <strong>At-risk</strong>' : ''}`,
      );
      marker.on('click', () => onSelectRef.current?.(pickup.id));
    }
    fitToPoints(map, pinned.map((entry) => entry.point));
    // Redraw only when the pinned set/status/selection actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, mapRef, layerRef]);

  return (
    <div className="rw-map-field">
      <div ref={containerRef} className="rw-map rw-map-desk" aria-label="All pickups map" />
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
          ? 'Map pin oda pickup edhuvum innum illa — pickup create pannum podhu pin podunga, inga theriyum. (Map: Chennai default)'
          : `${pinned.length} / ${pickups.length} pickups map-la iruku. Pin click panna andha pickup open aagum.`}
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
  const { mapRef, layerRef } = useBaseMap(containerRef, {
    center: centre || DEFAULT_MAP_CENTER,
    zoom: accepted ? 15 : 14,
  });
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
        .bindPopup('Approximate area — exact address + pin accept pannina dhaan theriyum.');
      map.setView([approx.latitude, approx.longitude], 14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, mapRef, layerRef]);

  if (!exact) {
    const directions = accepted ? googleMapsDirectionsUrl(pickup.pickupAddress) : null;
    return (
      <div className="rw-map-field">
        <p className="rw-map-note">
          Indha pickup-ku map pin illa — area hint{accepted ? ' + exact address' : ''} vechu paarunga.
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
      <div ref={containerRef} className="rw-map rw-map-volunteer" aria-label={accepted ? 'Exact pickup location map' : 'Approximate pickup area map'} />
      <p className="rw-map-note">
        {accepted
          ? 'Exact pin — neenga accept pannina dhaan idhu theriyum. Vera yaarkittayum share pannadhinga.'
          : 'Approximate area mattum dhaan (~500 m). Exact pin accept pannina apram dhaan theriyum.'}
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
