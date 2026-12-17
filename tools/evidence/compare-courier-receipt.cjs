const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { gunzipSync } = require('node:zlib');

function readEvidence(path) {
  const bytes = readFileSync(path);
  const evidence = JSON.parse(path.endsWith('.gz') ? gunzipSync(bytes) : bytes);
  assert.equal(evidence.provenance.dirty, false, 'Expected clean source provenance');
  return evidence;
}

function investigate(path) {
  const evidence = readEvidence(path);
  const { comparison, proof, rows } = evidence.pipelineCalibration;
  const { predicted, actual } = comparison.receipts;
  const index = predicted.findIndex((receipt, offset) =>
    receipt.tick !== actual[offset]?.tick || receipt.energy !== actual[offset]?.energy);
  assert.ok(index >= 0 && actual[index], 'Expected a comparable first differing receipt');
  const receipt = proof.result.delivery.receipts[index];
  const courier = proof.input.couriers.find(unit => unit.request === receipt.request);
  assert.ok(courier, 'Expected the configured courier behind the forecast receipt');
  const deliveryTicks = courier.deliveryTicks ?? 1;
  const quotedTransfer = predicted[index].tick - deliveryTicks;
  const transfers = proof.events.filter(event => event.actor === receipt.request && event.action === 'transfer' && event.amount > 0);
  const observedTransfer = transfers.find(event => event.tick === actual[index].tick - 1 && event.amount === actual[index].energy);
  assert.ok(observedTransfer, 'The first differing receipt must link to a matching next-tick native transfer by the quoted courier');
  const previousTransfer = transfers.findLast(event => event.tick < observedTransfer.tick);
  const pickup = proof.events.findLast(event => event.actor === receipt.request && event.action === 'withdraw'
    && event.tick > (previousTransfer?.tick ?? -1) && event.tick < observedTransfer.tick);
  assert.ok(pickup, 'Expected a native withdrawal before the transfer');
  const nominalPickup = quotedTransfer - courier.returnTicks - (courier.collectionTicks ?? 1);
  const collectionFrame = proof.frames.find(frame => frame.tick === nominalPickup)?.units.find(unit => unit.name === receipt.request);
  const collectionRow = rows.find(row => row.tick === nominalPickup);
  return {
    archive: path, source: evidence.provenance.commit, receipt: index + 1, courier: receipt.request,
    expected: { receipt: predicted[index], transferTick: quotedTransfer, nominalPickup },
    observed: { receipt: actual[index], transferTick: observedTransfer.tick, pickupTick: pickup.tick,
      nominalPickupFrame: collectionFrame, nominalPickupTasks: collectionRow?.units.find(unit => unit.name === receipt.request)?.tasks,
      nominalPickupRotationAfter: collectionRow?.actorAfter },
    delays: { pickupFromNominal: pickup.tick - nominalPickup,
      loadedLegFromNominal: observedTransfer.tick - pickup.tick - (quotedTransfer - nominalPickup) },
  };
}

const archives = process.argv.slice(2);
assert.ok(archives.length, 'Supply at least one configured-pipeline evidence archive');
console.log(JSON.stringify(archives.map(investigate), null, 2));
