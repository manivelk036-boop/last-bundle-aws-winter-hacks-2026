import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProof, completeReportWithProof, createCitizenReport, dispatchReport,
  findReportByTrackingId, publicReportView, reportToPickupInput, transparencyStats,
} from './citizen.js';
import {
  addVolunteer, createPickup, createWorkspace, offerPickup, respondToOffer, verifyHandoff,
} from './workspace.js';

const input = {
  needCategory: 'blanket', description: 'Elderly man sleeping on pavement, no blanket.',
  areaHint: 'Egmore, near bus stand', landmark: 'Opposite gate 2, pillar 4',
  peopleCount: 1, reporterName: 'Citizen', reporterContact: '9999999999',
  latitude: 13.0827, longitude: 80.2707,
};

test('citizen report creates tracking ID and validates', () => {
  const { ok, report } = createCitizenReport(input, { id: 'LB-TEST12', now: 1000 });
  assert.equal(ok, true);
  assert.equal(report.id, 'LB-TEST12');
  assert.equal(report.status, 'REPORTED');
  assert.equal(createCitizenReport({ ...input, description: 'x' }).ok, false);
  assert.equal(createCitizenReport({ ...input, longitude: '' }).ok, false);
});

test('public view leaks no exact location, contact, photo, or code', () => {
  const { report } = createCitizenReport(
    { ...input, photo: { name: 'a.jpg', dataUrl: 'data:image/jpeg;base64,xx' } },
    { id: 'LB-TEST12' },
  );
  const dispatched = dispatchReport([report], report.id, { pickupId: 'p1', beneficiaryCode: '4821' });
  const view = publicReportView(dispatched.report);
  const text = JSON.stringify(view);
  assert.equal(text.includes('13.0827'), false);
  assert.equal(text.includes('pillar'), false);
  assert.equal(text.includes('9999999999'), false);
  assert.equal(text.includes('4821'), false);
  assert.equal(view.areaHint, input.areaHint);
});

test('full cycle: report -> dispatch pickup -> accept -> proof verified -> transparency', () => {
  const { report } = createCitizenReport(input, { id: 'LB-CYCLE1', now: 1000 });
  let state = createWorkspace({ organisation: 'Seva Trust', coordinator: 'Meena', city: 'Chennai' }).state;
  state = addVolunteer(state, { name: 'Priya' }, 'vol-1').state;
  const created = createPickup(state, reportToPickupInput(report), 'pickup-1', 2000);
  assert.equal(created.ok, true);
  assert.equal(created.pickup.reportId, 'LB-CYCLE1');
  assert.equal(created.pickup.source, 'citizen-report');
  state = offerPickup(created.state, 'pickup-1', 'vol-1', 3000).state;
  state = respondToOffer(state, 'pickup-1', 'vol-1', true, 'P-ABC123', 4000).state;

  const dispatched = dispatchReport([report], report.id, {
    pickupId: 'pickup-1', volunteerId: 'vol-1', volunteerName: 'Priya', beneficiaryCode: '4821', now: 3500,
  });
  assert.equal(dispatched.report.status, 'DISPATCHED');

  const proof = buildProof(
    { latitude: 13.083, longitude: 80.271, accuracyM: 12, beneficiaryCode: '4821' },
    { expectedBeneficiaryCode: '4821', now: 5000 },
  );
  assert.equal(proof.verified, true);
  assert.equal(proof.beneficiaryCodeConfirmed, true);

  const done = verifyHandoff(state, 'pickup-1', 'P-ABC123', 5000, proof);
  assert.equal(done.ok, true);
  assert.equal(done.pickup.proof.verified, true);
  assert.ok(done.pickup.audit.some((e) => e.type === 'PROOF_VERIFIED'));
  // duplicate blocked
  assert.equal(verifyHandoff(done.state, 'pickup-1', 'P-ABC123', 6000, proof).outcome, 'ALREADY_COMPLETED');

  const completed = completeReportWithProof(dispatched.reports, report.id, proof, { volunteerName: 'Priya', now: 5000 });
  assert.equal(completed.report.status, 'PROOF_VERIFIED');
  assert.equal(findReportByTrackingId(completed.reports, 'lb-cycle1').id, 'LB-CYCLE1');
  const stats = transparencyStats(completed.reports, done.state.pickups);
  assert.deepEqual(
    [stats.reported, stats.dispatched, stats.delivered, stats.proofVerified],
    [1, 1, 1, 1],
  );
});

test('wrong beneficiary code blocks proof completion; geo alone is recorded not verified', () => {
  const proof = buildProof({ latitude: 13, longitude: 80, beneficiaryCode: '0000' },
    { expectedBeneficiaryCode: '4821' });
  assert.equal(proof.beneficiaryCodeMismatch, true);
  const { report } = createCitizenReport(input, { id: 'LB-X1' });
  const dispatched = dispatchReport([report], report.id, { pickupId: 'p1', beneficiaryCode: '4821' });
  assert.equal(completeReportWithProof(dispatched.reports, report.id, proof).ok, false);
  const geoOnly = buildProof({ latitude: 13, longitude: 80 });
  assert.equal(geoOnly.verified, false);
  assert.equal(geoOnly.method, 'geo-tag');
});
