import React from 'react';

export const SHIFT_STATUS_LABELS = {
  OPEN: 'Ready to claim',
  CLAIMED: 'Claimed',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Shift finished',
};

const SHIFT_ROSTER = [
  { id: 'A', label: 'Volunteer A' },
  { id: 'B', label: 'Maya (North)' },
  { id: 'C', label: 'Omar (South)' },
];

export function nextShiftAction(status) {
  switch (status) {
    case 'OPEN':
      return { id: 'claim', label: 'Claim shift' };
    case 'CLAIMED':
      return { id: 'check-in', label: 'Check in to shift' };
    case 'CHECKED_IN':
      return { id: 'finish', label: 'Finish shift' };
    case 'COMPLETED':
      return { id: 'reset', label: 'Reset shift' };
    default:
      return { id: null, label: 'Waiting for API' };
  }
}

function getShiftTone({ isOffline, isLoading, status }) {
  if (isOffline) return 'offline';
  if (isLoading) return 'loading';
  if (status === 'COMPLETED') return 'completed';
  if (status === 'CLAIMED' || status === 'CHECKED_IN') return 'active';
  return 'ready';
}

export default function ShiftsPanel({
  shifts,
  volunteers,
  selectedShiftId,
  onSelectShift,
  selectedVolunteer,
  onSelectVolunteer,
  onShiftAction,
  busy,
  isOffline,
  isLoading,
  shiftResult,
  Icon,
  formatTime,
}) {
  const roster = Array.isArray(volunteers) && volunteers.length ? volunteers : SHIFT_ROSTER;
  const activeShift = shifts.find((s) => s.shiftId === selectedShiftId) || shifts[0] || null;
  const activeId = activeShift?.shiftId || selectedShiftId;
  const status = activeShift?.status;
  const tone = getShiftTone({ isOffline, isLoading, status });
  const statusText = isOffline
    ? 'API offline'
    : isLoading
      ? 'Connecting…'
      : SHIFT_STATUS_LABELS[status] || status;
  const action = nextShiftAction(status);
  const canAct = Boolean(action.id && activeShift && !busy && !isOffline);

  function triggerPrimary() {
    if (!canAct) return;
    if (action.id === 'claim') {
      return onShiftAction(activeId, 'claim', { volunteer: selectedVolunteer });
    }
    if (action.id === 'check-in') {
      return onShiftAction(activeId, 'check-in', { volunteer: activeShift.volunteer });
    }
    return onShiftAction(activeId, action.id, {});
  }

  return (
    <div className="desk-two-col" id="shifts-workspace">
      <div className="queue-column">
        <section className="queue-panel" aria-label="Volunteer shifts roster">
          <div className="queue-panel-head">
            <h2 className="panel-heading">Volunteer shifts</h2>
            <span className="queue-summary">{shifts.length} shifts</span>
          </div>

          <div className="queue-groups">
            {shifts.length === 0 ? (
              <div className={`queue-state-box ${isOffline ? 'is-offline' : 'is-loading'}`} role="status">
                <Icon kind={isOffline ? 'offline' : 'loader'} size={16} />
                <span>
                  {isOffline
                    ? 'API offline — start local SAM server on port 3001.'
                    : 'Loading synthetic volunteer shifts…'}
                </span>
              </div>
            ) : (
              <div className="queue-grid" role="list">
                {shifts.map((shift) => {
                  const isSelected = shift.shiftId === activeId;
                  const itemTone = getShiftTone({ isOffline, isLoading: false, status: shift.status });
                  return (
                    <button
                      key={shift.shiftId}
                      type="button"
                      role="listitem"
                      aria-current={isSelected ? 'true' : undefined}
                      className={`queue-card shift-card tone-${itemTone} ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => onSelectShift(shift.shiftId)}
                    >
                      <div className="qc-top">
                        <div className="qc-title-group">
                          <strong>{shift.title}</strong>
                          <span className="qc-id">{shift.shiftId}</span>
                        </div>
                        <span className={`qc-pill tone-${itemTone}`}>
                          {SHIFT_STATUS_LABELS[shift.status] || shift.status}
                        </span>
                      </div>
                      <div className="qc-cat-row">
                        <span className="qc-category">{shift.category}</span>
                        <span className="qc-cutoff">{shift.scheduledTime}</span>
                      </div>
                      <div className="qc-meta">
                        <span>{shift.location}</span>
                      </div>
                      <div className="qc-foot">
                        <span>{shift.volunteerLabel || 'Unassigned'}</span>
                        {shift.status === 'COMPLETED' && <span className="qc-done">Finished</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="shift-policy-note">
            <Icon kind="shield" size={14} />
            <span>No pickup codes issued for shifts · Excluded from pickup history CSV.</span>
          </div>
        </section>
      </div>

      <div className="detail-column">
        <section className="left-col" aria-label="Selected shift status and actions">
          <div className={`status-panel tone-${tone}`}>
            <div className="panel-top-row">
              <div>
                <span className="eyebrow-tag">
                  {activeShift ? `${activeShift.category} · ${activeShift.shiftId}` : 'Volunteer Shifts'}
                </span>
                <h2 className="bundle-title">
                  {activeShift?.title || 'Volunteer Shift'}
                </h2>
              </div>

              <span className={`status-badge tone-${tone}`} aria-live="polite">
                <Icon kind={status === 'COMPLETED' ? 'checkCircle' : status === 'OPEN' ? 'box' : 'clock'} size={16} />
                <span>{statusText}</span>
              </span>
            </div>

            <div className="metrics-row">
              <div className="metric-box">
                <span className="metric-label">Scheduled time</span>
                <strong className="metric-value">{activeShift?.scheduledTime || '—'}</strong>
              </div>
              <div className="metric-box">
                <span className="metric-label">Location</span>
                <strong className="metric-value">{activeShift?.location || '—'}</strong>
              </div>
              <div className="metric-box">
                <span className="metric-label">Volunteer (fictional)</span>
                <strong className={`metric-value ${status === 'COMPLETED' ? 'is-mint' : ''}`}>
                  {activeShift?.volunteerLabel || 'Unassigned'}
                </strong>
              </div>
            </div>

            {activeShift?.summary && (
              <p className="shift-summary-text">{activeShift.summary}</p>
            )}

            {status === 'OPEN' && (
              <div className="shift-volunteer-picker" role="radiogroup" aria-label="Select volunteer for shift">
                <span className="shift-picker-label">Select fictional volunteer</span>
                <div className="shift-roster-grid">
                  {roster.map((v) => {
                    const selected = selectedVolunteer === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`shift-vol-btn ${selected ? 'is-selected' : ''}`}
                        onClick={() => onSelectVolunteer(v.id)}
                      >
                        <Icon kind="users" size={14} />
                        <span>{v.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isOffline && (
              <div className="alert-panel is-danger" role="alert">
                <Icon kind="offline" size={20} />
                <div>
                  <strong>Local SAM API offline</strong>
                  <p>Start SAM local on port 3001 to persist shift updates.</p>
                </div>
              </div>
            )}

            <div className="primary-cta-wrap">
              <button
                type="button"
                id="shift-primary-cta"
                className={`btn btn-hero desktop-cta ${status === 'COMPLETED' ? 'is-mint' : 'is-cyan'}`}
                disabled={!canAct}
                onClick={triggerPrimary}
              >
                <span>{action.label}</span>
                <Icon kind="arrow" size={19} />
              </button>
            </div>

            <div className="shift-policy-banner" role="status">
              <Icon kind="lock" size={15} />
              <span>
                Shift verification only — no pickup code issued and omitted from <code>last-bundle-history.csv</code>.
              </span>
            </div>
          </div>
        </section>

        <section className="side-panel" aria-labelledby="shift-audit-heading">
          <div className="side-head">
            <h2 id="shift-audit-heading">Shift activity log</h2>
            <span className="side-sub">{activeId} · DynamoDB</span>
          </div>

          {!activeShift?.events?.length ? (
            <p className="empty-log">
              {isLoading ? 'Loading shift history…' : `No activity recorded for ${activeId} yet.`}
            </p>
          ) : (
            <ol className="audit-list">
              {activeShift.events.map((ev, idx) => (
                <li
                  key={`${ev.type}-${ev.at}-${idx}`}
                  className={ev.type === 'FINISHED' ? 'is-completed' : ''}
                >
                  <span className="audit-dot" aria-hidden="true" />
                  <div className="audit-text">
                    <strong>{ev.type.replaceAll('_', ' ')}</strong>
                    <span>{ev.volunteerLabel || `Volunteer ${ev.volunteer}`}</span>
                  </div>
                  <time>{formatTime(ev.at)}</time>
                </li>
              ))}
            </ol>
          )}

          {shiftResult && shiftResult.outcome !== 'STATE' && (
            <div className={`api-toast ${shiftResult.http === 200 ? 'is-ok' : 'is-err'}`} role="status">
              <strong>
                {shiftResult.http} · {shiftResult.outcome}
              </strong>
              <span>Shift state updated cleanly without issuing a pickup code.</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
