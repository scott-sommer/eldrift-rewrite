const assert = require('node:assert/strict');
function verifyPaidRecoverySnapshots(memory,evidence) {
  const rows = memory.pipelineRecoverySnapshots; evidence.paidRecoverySnapshots = rows;
  assert.deepEqual(rows.map(row => row.tick),Array.from({ length: 31 },(_,i) => 800+i));
  const initial = memory.pipelinePaidHomeSnapshots[0].result.observation.sources.flatMap(source => source.couriers);
  let banking = 0,witnessed = 0;
  for (const row of rows) for (const result of row.results) {
    if (result.status !== 'captured') continue;
    const capture = result.capture,original = initial.find(courier => courier.paid.request === capture.name);
    assert.ok(original); assert.equal(capture.unit,original.opening.observed.unit,'same original paid native body');
    const native = memory.pipelineRows.find(frame => frame.tick === row.tick).units.find(unit => unit.name === capture.name);
    assert.ok(native); assert.equal(capture.energy,native.cargo); assert.equal(capture.position.room,native.room);
    const journal = row.seed.find(record => record.key === 'logistics-attempts/'+capture.unit)?.value.data;
    if (capture.task) {
      banking++; assert.equal(capture.task.request.source,capture.unit);
      assert.equal(capture.task.request.owner,'logistics:'+JSON.stringify(['cargo-recovery','W0N1']));
      assert.ok(row.tick > memory.pipelineStopped,'native recovery task follows fixture withdrawal');
    }
    if (capture.journal?.attempt && !capture.journal.acknowledged && journal?.result?.status === 'observed' && journal.result.amount > 0) {
      assert.ok(row.world,'actual native snapshot reaches the whole-home forecast');
      assert.ok(row.world.discovered.includes(capture.unit));
      assert.equal(row.world.sameReplay,true);
      assert.deepEqual(row.world.deliveries,[]);
      assert.deepEqual(row.world.effects,[]);
      assert.equal(row.world.openingBank,row.world.closingBank);
      assert.equal(row.world.fundingBank,row.world.closingBank);
      assert.equal(row.world.deliveredEnergy,0);
      assert.deepEqual(row.world.receipts,[]);
      assert.equal(row.world.journal.acknowledged,true);
      witnessed++; const attempt = capture.journal.attempt;
      const records = row.seed.find(record => record.key === 'logistics-requests/W0N1').value.data.records;
      const request = records.find(record => record.request.owner === capture.task.request.owner && record.request.id === capture.task.request.id);
      assert.deepEqual(request.receipts.find(receipt => receipt.id === attempt.id),{ id: attempt.id,amount: journal.result.amount });
      assert.equal(journal.acknowledged,false,'capture leaves settlement acknowledgement to the owner');
    }
  }
  verifyDispatch(rows);
  assert.ok(banking > 0,'capture real native retained paid banking tasks');
  assert.ok(witnessed > 0,'seed a real reflected native bank delivery before owner dispatch');
}
module.exports = { verifyPaidRecoverySnapshots };

function verifyDispatch(rows) {
  const dispatch = rows.find(row => row.tick === 811).dispatch;
  assert.ok(dispatch);
  assert.deepEqual(dispatch.rows.map(row => row.tick),[811,812,813]);
  for (const row of dispatch.rows) assert.equal(row.sameReplay,true);
  for (const row of dispatch.rows.slice(0,2)) {
    const actual = rows.find(next => next.tick === row.tick+1).results.find(result => result.capture?.unit === dispatch.unit).capture;
    assert.deepEqual(row.position,actual.position);
    assert.equal(row.energy,actual.energy);
  }
  assert.deepEqual(dispatch.rows.flatMap(row => row.effects.map(effect => effect.amount)),[56]);
  assert.deepEqual(dispatch.rows.flatMap(row => row.deliveries.map(delivery => delivery.energy)),[56]);
  assert.equal(dispatch.rows[2].deliveries[0].tick,813);
}
