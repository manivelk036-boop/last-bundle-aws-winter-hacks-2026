const allowedEvents = {
  CLAIMED: 'Claimed',
  REASSIGNED: 'Reassigned',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Completed',
};

export function createHandoffReceipt(state) {
  if (state?.status !== 'COMPLETED' || state.completionCount !== 1 || !Array.isArray(state.events)) return null;
  const done = state.events.filter((event) => event.type === 'COMPLETED');
  if (done.length !== 1 || done[0].volunteer !== state.volunteer) return null;
  const date = new Date(done[0].at);
  if (!Number.isFinite(date.getTime())) return null;
  const when = date.toISOString();
  const filename = `last-bundle-${state.bundle.replace(/[^a-zA-Z0-9-]/g, '')}-receipt.txt`;
  const collector = state.volunteerLabel || `Volunteer ${state.volunteer}`;
  const history = state.events
    .filter((event) => Object.hasOwn(allowedEvents, event.type))
    .map((event) => `${allowedEvents[event.type]} (${event.volunteerLabel || `Volunteer ${event.volunteer}`})`)
    .join(' → ');
  return {
    filename,
    when,
    text: [
      'LAST BUNDLE | HANDOFF RECEIPT',
      'Synthetic data — local demo only.',
      `Pickup: ${state.bundle}`,
      `Desk: ${state.pickup}`,
      `Quantity: ${state.blankets} blankets`,
      `Collected by: ${collector}`,
      `Completed at (UTC): ${when}`,
      'Completions: 1',
      `Audit trail: ${history}`,
      '',
    ].join('\n'),
  };
}
