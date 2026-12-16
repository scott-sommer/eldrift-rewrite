const assert = require('node:assert/strict');
function verifyStartupTravel(probes) {
  assert.equal(probes.length,2);
  const [first,last] = probes;
  assert.equal(first.tick,149); assert.equal(first.beforeLegs,0); assert.equal(first.afterLegs,2); assert.equal(first.afterRevision,2);
  assert.deepEqual(first.result,{ status: 'deferred',reason: 'leg-budget',completedLegs: 2 });
  assert.equal(last.tick,150); assert.equal(last.beforeLegs,2); assert.equal(last.afterLegs,5); assert.equal(last.afterRevision,5);
  const result = last.result; assert.equal(result.status,'complete'); assert.equal(result.observedAt,150);
  const geometry = last.motionGeometry; assert.equal(geometry.status,'ready');
  assert.equal(geometry.observedAt,150); assert.equal(geometry.quoteIdentity,result.identity);
  assert.equal(geometry.geometry.routes.length,1); assert.ok(geometry.geometry.terrain.length > 0);
  const route = geometry.geometry.routes[0]; assert.equal(route.request,'projection-courier');
  for (const leg of [route.approach,route.empty,route.loaded]) { assert.equal(leg.unit,'projection-courier'); assert.equal(leg.order,'projection-courier'); assert.ok(leg.path.length > 0); }
  assert.ok(geometry.geometry.terrain.every(fact => [1,2,10].includes(fact.rate)));
  const projected = last.motionProject;
  assert.equal(projected.status,'ready'); assert.equal(projected.quoteIdentity,result.identity);
  assert.equal(projected.observedAt,result.observedAt); assert.equal(projected.format,10);
  assert.equal(projected.miner,result.facts.workers[0].name); assert.deepEqual(projected.couriers,['projection-courier']);
  assert.deepEqual(projected.births.map(birth => birth.request),['projection-courier']);
  assert.equal(projected.tripCount,1); assert.equal(projected.through,40); assert.equal(projected.sameReplay,true);
  const plan = result.plan;
  assert.deepEqual(result.rooms,['W0N1','E0N1']); assert.equal(result.facts.observedAt,150);
  assert.deepEqual(result.legs.map(leg => leg.kind),['miner-approach','miner-return','courier-approach','courier-empty','courier-loaded']);
  const targets = [plan.station,plan.endpoint.deposit,plan.collection,plan.collection,plan.endpoint.deposit];
  result.legs.forEach((leg,index) => { assert.deepEqual(leg.arrival,targets[index]); assert.ok(leg.ticks > 0 && Number.isSafeInteger(leg.ticks)); });
  for (const leg of result.legs) {
    assert.ok(Array.isArray(leg.path) && leg.path.length > 0 && leg.path.length <= 2500,'native travel retains bounded measured geometry');
    assert.deepEqual(leg.path.at(-1),leg.arrival);
  }
  assert.equal(result.operations,result.legs.reduce((sum,leg) => sum+leg.operations,0));
  assert.ok(result.operations > 0);
  assert.notDeepEqual(plan.spawn.exit,plan.endpoint.deposit);
}
module.exports = { verifyStartupTravel };
