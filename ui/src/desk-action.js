export function nextDeskAction({
  status,
  volunteer,
  codes = {},
  staleChecked = false,
  hasEligibleBackup = true,
}) {
  const isBackup = Boolean(volunteer && volunteer !== 'A' && volunteer !== '-');
  if (status === 'OPEN') return { id: 'claim', label: 'Start pickup' };
  if (status === 'NO_SHOW' && volunteer === 'A') {
    if (!hasEligibleBackup) {
      return { id: 'extend-window', label: 'Confirm new window (+15 min)' };
    }
    return { id: 'reassign', label: 'Assign backup' };
  }
  if (status === 'CLAIMED' && isBackup) return { id: 'check-in', label: 'Confirm check-in' };
  if (status === 'COMPLETED') return { id: 'receipt', label: 'View receipt' };
  if (status === 'CHECKED_IN' && isBackup) {
    if (!staleChecked && codes.A) return { id: 'stale', label: 'Try old code' };
    if (codes[volunteer]) return { id: 'race', label: `Race ${volunteer}’s code twice` };
    return { id: null, label: `Open the browser tab that issued ${volunteer}’s code` };
  }
  if (status === 'NO_SHOW') return { id: 'reset', label: 'Start a fresh demo' };
  return { id: null, label: status ? 'No action needed yet' : 'Waiting for the local API' };
}
