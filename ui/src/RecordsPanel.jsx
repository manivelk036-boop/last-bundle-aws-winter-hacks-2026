import React, { useMemo, useState } from 'react';
import {
  buildDatabase, databaseCounts, filterRecords, loadSyncQueue,
  recordsExportJson, recordsFromState, recordsToCsv, sampleRecords,
  volunteerRecordSummary,
} from './records.js';

function downloadText(filename, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
}

const fmt = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}) : '—');

// Coordinator Records page: every order event, stored permanently in the
// local database (IndexedDB), exportable, and queued for backend sync.
export function RecordsPanel({ state, session, onSyncRecords, syncBusy, syncMessage }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ALL');
  const [showSample, setShowSample] = useState(false);
  const records = useMemo(() => recordsFromState(state), [state]);
  const visible = filterRecords(
    showSample && records.length === 0 ? sampleRecords() : records,
    { query, status },
  );
  const counts = databaseCounts(buildDatabase(state, { session }));
  const volunteers = volunteerRecordSummary(state, records);
  const queued = loadSyncQueue().length;

  return (
    <section className="rw-card" aria-label="Records database">
      <div className="rw-section-head">
        <h2>🗄️ Records — order database</h2>
        <span className="rw-status is-accepted">{records.length} records stored</span>
      </div>
      <p className="rw-muted">
        Every order, offer, acceptance, missed check-in and completion is stored
        permanently in this device database (IndexedDB): {counts.orders} orders,{' '}
        {counts.volunteers} volunteers, {counts.donations} donations, {counts.shifts} shifts,{' '}
        {counts.receipts} receipts. No exact addresses or codes in records.
        {queued > 0 && <> {queued} record(s) queued for backend sync.</>}
      </p>
      <div className="rw-actions">
        <input
          aria-label="Search records" placeholder="Search item, area, volunteer, donor…"
          value={query} onChange={(e) => setQuery(e.target.value)}
          style={{ flex: '1 1 220px', padding: '10px 12px', borderRadius: 10, border: '1px solid #d8e2da' }}
        />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}
          style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #d8e2da' }}>
          <option value="ALL">All statuses</option>
          <option value="READY">Ready</option>
          <option value="AWAITING_ACCEPTANCE">Awaiting acceptance</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="NEEDS_ATTENTION">Needs attention</option>
          <option value="COMPLETED">Completed</option>
        </select>
      </div>
      {records.length === 0 && (
        <p className="rw-muted">
          No records yet — create a pickup and its history will be stored here.{' '}
          <button type="button" className="rw-btn rw-btn-small" onClick={() => setShowSample(!showSample)}>
            {showSample ? 'Hide sample records' : 'Show sample records'}
          </button>
        </p>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table className="rw-records-table">
          <thead>
            <tr><th>Time</th><th>Event</th><th>Order</th><th>Area</th><th>Volunteer</th><th>Donor</th><th>Status</th></tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td>{fmt(r.at)}</td>
                <td>{r.label}{r.sample ? ' · sample' : ''}</td>
                <td>{r.itemName} ({r.quantity} {r.unit})</td>
                <td>{r.areaHint}</td>
                <td>{r.volunteerName || '—'}</td>
                <td>{r.donorName || '—'}</td>
                <td>{r.status}</td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr><td colSpan="7">No records match this search.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {volunteers.length > 0 && (
        <>
          <h3>Volunteer records</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="rw-records-table">
              <thead><tr><th>Volunteer</th><th>Offered</th><th>Accepted</th><th>Declined</th><th>Missed</th><th>Completed</th></tr></thead>
              <tbody>
                {volunteers.map((v) => (
                  <tr key={v.volunteerId}>
                    <td>{v.name}</td><td>{v.offered}</td><td>{v.accepted}</td>
                    <td>{v.declined}</td><td>{v.missed}</td><td>{v.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="rw-actions">
        <button type="button" className="rw-btn" onClick={() => downloadText('last-bundle-records.csv', recordsToCsv(records), 'text/csv')}>
          Export records CSV
        </button>
        <button type="button" className="rw-btn" onClick={() => downloadText('last-bundle-database.json', recordsExportJson(state), 'application/json')}>
          Export database JSON
        </button>
        <button type="button" className="rw-btn" onClick={() => window.print()}>
          Print records / receipt
        </button>
        {onSyncRecords && (
          <button type="button" className="rw-btn rw-btn-primary" disabled={syncBusy} onClick={onSyncRecords}>
            {syncBusy ? 'Syncing…' : 'Sync records to backend'}
          </button>
        )}
      </div>
      {syncMessage && <p className="rw-muted" role="status">{syncMessage}</p>}
    </section>
  );
}

// Compact history list for volunteer / donor homes.
export function HistoryList({ title, records }) {
  return (
    <section className="rw-card" aria-label={title} style={{ marginTop: 18 }}>
      <h2>🧾 {title} ({records.length})</h2>
      {records.length === 0 && (
        <p className="rw-muted">No history yet. Every order event will be stored here permanently.</p>
      )}
      {records.map((r) => (
        <article key={r.id} className="rw-pickup">
          <div className="rw-pickup-head">
            <strong>{r.itemName}</strong>
            <span className="rw-status">{r.label}</span>
          </div>
          <p className="rw-meta">{fmt(r.at)} · {r.areaHint} · {r.quantity} {r.unit} · {r.status}</p>
        </article>
      ))}
    </section>
  );
}
