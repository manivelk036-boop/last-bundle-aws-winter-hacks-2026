const allowedEvents = {
  CLAIMED: 'Claimed',
  OFFER_CREATED: 'Backup offered',
  OFFER_DECLINED: 'Offer declined',
  OFFER_EXPIRED: 'Offer expired',
  OFFER_REJECTED: 'Offer rejected',
  OFFER_ACCEPTED: 'Offer accepted',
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
  const category = state.category || 'Winter Essentials';
  const itemName = state.itemName || 'Blanket Bundle';
  const quantity = state.quantity ?? state.blankets ?? 12;
  const unit = state.unit || 'blankets';
  const neededBy = state.neededBy && state.neededBy.trim() ? state.neededBy.trim() : 'Not specified';
  const cutoff = state.defaultCutoffMinutes ?? state.cutoffRemainingMinutes ?? 14;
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
      `Category: ${category}`,
      `Item: ${itemName}`,
      `Desk: ${state.pickup}`,
      `Needed by: ${neededBy}`,
      `Quantity: ${quantity} ${unit}`,
      `Cutoff window: ${cutoff} min`,
      `Collected by: ${collector}`,
      `Completed at (UTC): ${when}`,
      'Completions: 1',
      `Audit trail: ${history}`,
      '',
    ].join('\n'),
  };
}
