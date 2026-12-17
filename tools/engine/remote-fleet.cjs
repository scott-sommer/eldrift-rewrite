const assert = require('node:assert/strict');
const { remoteTransportWorld } = require('./remote-transport.cjs');
const { loseFleetHome,verifyFleetHomeLoss,addAlternateHome } = require('./remote-fleet-home-loss.cjs');
const { reloadStampDraft } = require('./stamp-draft.cjs');
async function remoteFleetWorld(server,bot,mode,longHaul) {
  await remoteTransportWorld(server,bot);
  if (mode === 'border') {
    await server.world.addRoomObject('E0N1','creep',0,24,{ name: 'returning-miner',user: bot.id,
      body: [...Array(4).fill({ type: 'work',hits: 100 }),{ type: 'carry',hits: 100 },...Array(2).fill({ type: 'move',hits: 100 })],
      store: { energy: 24 },storeCapacity: 50,hits: 700,hitsMax: 700,spawning: false,fatigue: 0,ageTime: 1500 });
    for (const [name,x,y] of [['parked-a',46,24],['parked-b',48,22],['parked-c',48,23]]) await server.world.addRoomObject('W0N1','creep',x,y,{
      name,user: bot.id,body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
  }
  if (mode === 'border') await server.world.addRoomObject('W0N1','creep',49,22,{ name: 'returning-courier',user: bot.id,
    body: ['carry','carry','move','move'].map(type => ({ type,hits: 100 })),store: { energy: 52 },storeCapacity: 100,
    hits: 400,hitsMax: 400,spawning: false,fatigue: 0,ageTime: 1500 });
  if (mode === 'lifetime') {
    const { db } = await server.world.load();
    if (longHaul) {
      await db['rooms.objects'].update({ room: 'E0N1',type: 'source' },{ $set: { x: 22 } });
      await db['rooms.objects'].update({ room: 'E0N1',type: 'container' },{ $set: { x: 21 } });
    }
    await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 8 } });
    for (let index=20; index<60; index++) await server.world.addRoomObject('W0N1','extension',20+index%5,20+Math.floor(index/5),
      { user: bot.id,store: { energy: 50 },storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000 });
  }
  if (mode === 'bootstrap') {
    const { db } = await server.world.load();
    await db['rooms.objects'].removeWhere({ room: 'E0N1',type: 'container' });
  }
}
function createRemoteFleetChanges(mode,contended,alternateHome,reassign) {
  const seen = new Set(), metadata = { mode,contended,alternateHome,reassign,streamedRows: [],confirmationResets: [],replacement: null,damage: null };
  async function change(server,bot,modules,index) {
    const { db } = await server.world.load();
    if (index === 1) await db['rooms.objects'].removeWhere({ room: 'E0N1',type: 'creep',name: 'reservation-witness' });
    const memory = JSON.parse((await bot.memory) || '{}'), row = memory.remoteFleetRows?.at(-1), now = Number(await server.world.gameTime);
    if (mode === 'home-loss' && !metadata.homeLoss && memory.remoteFleetLossUnit) {
      metadata.homeLoss = await loseFleetHome(db,memory,row,now);
      if (alternateHome) await addAlternateHome(server,bot,reassign);
      return reloadStampDraft(server,bot,modules,index,[index]);
    }
    if (mode === 'lifetime' && row && metadata.streamedRows.at(-1)?.tick !== row.tick) metadata.streamedRows.push(row);
    if (mode === 'replacement' && !metadata.replacement && row?.credited >= 100 && row.tick >= 100) {
      const unit = row.units.find(unit => unit.kind === 'courier' && !unit.spawning);
      if (unit) { await db['rooms.objects'].update({ _id: unit.id },{ $set: { ageTime: now+40 } }); metadata.replacement = { id: unit.id,tick: now,deathAt: now+40,before: row.units.filter(unit => unit.kind === 'courier').map(unit => unit.id) }; }
    }
    if (mode === 'damage' && !metadata.damage && row?.credited >= 100 && row.tick >= 100) {
      const unit = row.units.find(unit => unit.kind === 'courier' && !unit.spawning);
      if (unit) {
        const actual = await db['rooms.objects'].findOne({ _id: unit.id }), body = actual.body.map(part => ({ ...part }));
        const partIndex = body.findIndex(part => part.type === 'move' && part.hits > 0);
        assert.ok(partIndex >= 0); const lost = body[partIndex].hits; body[partIndex].hits = 0;
        await db['rooms.objects'].update({ _id: unit.id },{ $set: { body,hits: actual.hits-lost } });
        metadata.damage = { id: unit.id,tick: now,partIndex,before: row.units.filter(unit => unit.kind === 'courier').map(unit => unit.id) };
      }
    }
    const pending = row?.units.find(unit => unit.journal && !unit.journal.acknowledged && unit.journal.tick === row.tick);
    if (pending && !seen.has(pending.journal.id)) {
      seen.add(pending.journal.id); metadata.confirmationResets.push(now); return reloadStampDraft(server,bot,modules,index,[index]);
    }
    return reloadStampDraft(server,bot,modules,index,[12]);
  }
  return { change,metadata };
}
async function verifyRemoteFleet(memory,evidence,metadata,server) {
  if (metadata.mode === 'border') {
    evidence.remoteBorder = { rows: memory.borderRows };
    assert.equal(memory.borderRows.length,20); assert.deepEqual(evidence.errors,[]);
    assert.equal(memory.borderRows.at(-1).position.room,'W0N1');
    assert.ok(memory.borderRows.every(row => row.cargo === 24 && row.outcome.status !== 'failed'));
    assert.equal(memory.borderRows.at(-1).courier.position.room,'W0N1');
    assert.ok(memory.borderRows.every(row => row.courier.cargo === 52 && row.courier.outcome.status !== 'failed'));
    assert.ok(memory.borderRows.some(row => row.batch?.resolution.denied.length > 0),'fixture must exercise actual traffic denial'); return;
  }
  const rows = metadata.mode === 'lifetime' ? [...metadata.streamedRows,...memory.remoteFleetRows] : memory.remoteFleetRows, last = rows.at(-1);
  if (metadata.mode === 'lifetime') { delete metadata.streamedRows; rows.forEach((row,index) => assert.equal(row.tick,index+1)); }
  evidence.remoteFleet = { rows,metadata,reloads: memory.stampReloads,attempts: memory.remoteFleetAttempts,receipts: memory.remoteFleetReceipts,bindings: memory.remoteFleetBindings };
  if (metadata.mode === 'home-loss') return verifyFleetHomeLoss(memory,evidence,server);
  assert.equal(rows.length,metadata.mode === 'lifetime' ? 1750 : metadata.mode === 'bootstrap' ? 1500 : metadata.mode === 'budget' ? 280 : 260); assert.deepEqual(evidence.errors,[]); assert.deepEqual(evidence.messages,[]);
  assert.ok(last.revokedAt >= 180); assert.ok(last.credited >= 200);
  assert.ok(rows.some(row => row.units.some(unit => unit.kind === 'miner' && unit.room === 'E0N1' && unit.tasks.includes('remote-mine'))));
  assert.ok(rows.some(row => row.units.some(unit => unit.kind === 'courier' && unit.tasks.includes('haul'))));
  assert.ok(last.units.every(unit => unit.room === 'W0N1' && unit.cargo === 0 && unit.tasks.length === 0 && !unit.spawning));
  assert.equal(last.quantities,0); assert.equal(last.miningClaims,0);
  if (metadata.contended) evidence.remoteFleet.contention = memory.remoteFleetExpense ?? null;
  const contention = metadata.contended ? verifyContendedBirth(memory,rows) : undefined;
  if (contention) evidence.remoteFleet.contention = contention;
  let passiveEnergy = 0;
  for (let index=0; index<rows.length-1; index++) {
    const current = rows[index], next = rows[index+1], spent = next.birthCost-current.birthCost+(current.tick === contention?.paidAt ? contention.cost : 0);
    const generated = current.spawnEnergy-spent < 300 ? 1 : 0; passiveEnergy += generated;
    assert.equal(next.spawnEnergy,current.spawnEnergy-spent+generated,'pinned engine passive spawn generation must match each observed step');
    assert.ok(next.storageEnergy >= next.credited,'credit cannot precede physical home stock');
    const pending = next.units.filter(unit => unit.journal?.kind === 'transfer' && !unit.journal.acknowledged).reduce((sum,unit) => sum+unit.journal.amount,0);
    assert.ok(next.storageEnergy-next.credited <= pending,'uncredited physical home stock must be bounded by pending confirmations');
  }
  evidence.remoteFleet.passiveSpawnEnergy = passiveEnergy;
  evidence.remoteFleet.maximumUncreditedPhysical = Math.max(...rows.map(row => row.storageEnergy-row.credited));
  assert.equal(last.storageEnergy,last.credited,'final confirmed ledger must exactly match home storage');
  assert.equal(last.homeTotal,(metadata.mode === 'lifetime' ? 3300 : 1300)-last.birthCost-(contention?.cost ?? 0)+last.credited+passiveEnergy,'home inventory must separate births, confirmed deliveries and passive spawn energy');
  const { db } = await server.world.load(), source = await db['rooms.objects'].findOne({ room: 'E0N1',type: 'source' });
  const container = await db['rooms.objects'].findOne({ room: 'E0N1',type: 'container' });
  evidence.remoteFleet.finalWorld = { sourceEnergy: source.energy,containerEnergy: container.store.energy };
  if (!['bootstrap','lifetime'].includes(metadata.mode)) assert.equal(1500-source.energy,last.credited+container.store.energy,'all harvested energy must be conserved after retirement');
  else if (metadata.mode === 'bootstrap') {
    const sites = rows.flatMap(row => row.sites.filter(site => site.type === 'container'));
    assert.equal(rows[0].containerEnergy,null,'bootstrap must not seed a container');
    assert.ok(sites.some(site => site.progress > 0),'recruited miner must actually build the site');
    assert.ok(sites.some(site => site.progress >= site.total-50),'build progress must approach completion');
    assert.ok(container && sites.some(site => site.x === container.x && site.y === container.y),'native container must match an automatically built site');
    assert.ok(rows.some(row => row.containerEnergy > 0),'completed container must receive mined energy');
    evidence.remoteFleet.bootstrap = { firstSite: rows.find(row => row.sites.length)?.tick,firstProgress: rows.find(row => row.sites.some(site => site.progress > 0))?.tick,firstContainer: rows.find(row => row.containerEnergy !== null)?.tick,firstCredit: rows.find(row => row.credited > 0)?.tick };
  }
  if (metadata.mode === 'lifetime') {
    evidence.remoteFleet.servicePoints = { miner: { x: source.x,y: source.y },courier: { x: container.x,y: container.y } };
    evidence.remoteFleet.naturalHandoffs = verifyNaturalHandoffs(rows,evidence.remoteFleet.servicePoints);
  }
  if (metadata.mode === 'lifetime') {
    assert.ok(rows.every(row => row.unrelatedIntact && row.sentinelIntact));
    assert.equal(last.pendingCount,1);
  } else {
    const unrelated = rows[0].pending.find(request => request.id === 'unrelated-request');
    for (const row of rows) {
      assert.deepEqual(row.sentinel,rows[0].sentinel);
      assert.deepEqual(row.pending.find(request => request.id === 'unrelated-request'),unrelated);
    }
    assert.equal(last.pending.length,1);
  }
  assert.ok(metadata.confirmationResets.length >= 4);
  for (const tick of metadata.confirmationResets) assert.ok(memory.stampReloads.includes(tick));
  if (metadata.mode === 'migration') {
    assert.equal(last.migratedAt,100);
    for (const row of rows.filter(row => row.tick >= 101)) assert.deepEqual(row.schemaVersions,[3,2,2]);
    assert.deepEqual(rows.find(row => row.tick === 99).fleet.actors.map(actor => actor.owner).sort(),last.fleet.actors.map(actor => actor.owner).sort());
    assert.ok(rows.some(row => row.tick > 110 && row.credited > rows.find(row => row.tick === 99).credited),'migration must return to productive service');
  }
  if (metadata.mode === 'cancel') {
    assert.ok(last.cancelled); const { tick,name } = last.cancelled;
    assert.ok(rows.filter(row => row.tick > tick).every(row => !row.units.some(unit => unit.name === name)),'cancelled spawning worker must actually disappear');
    assert.ok(rows.some(row => row.tick > tick+6 && row.units.some(unit => unit.kind === 'miner' && !unit.spawning)));
  }
  if (metadata.mode === 'damage') {
    assert.ok(metadata.damage);
    const damage = metadata.damage;
    assert.ok(rows.some(row => row.tick > damage.tick && row.units.some(unit => unit.id === damage.id && unit.moves === 1)),'the fixture must actually remove movement capacity');
    assert.ok(rows.some(row => row.tick > damage.tick && row.tick <= damage.tick+40 && row.units.some(unit => unit.kind === 'courier' && !damage.before.includes(unit.id) && !unit.spawning && unit.room === 'E0N1')));
    assert.ok(rows.some(row => row.tick > damage.tick && row.units.some(unit => unit.id === damage.id && unit.room === 'W0N1' && unit.cargo === 0 && unit.tasks.length === 0)),'damaged unit must return its cargo safely');
  }
  if (metadata.mode === 'replacement') {
    assert.ok(metadata.replacement);
    const replacement = metadata.replacement;
    assert.ok(rows.some(row => row.tick < replacement.deathAt && row.units.some(unit => unit.kind === 'courier' && !replacement.before.includes(unit.id) && !unit.spawning && unit.room === 'E0N1')),'replacement must arrive before controlled old-worker death');
    assert.ok(rows.some(row => row.tick >= replacement.deathAt && !row.units.some(unit => unit.id === replacement.id)));
  }
}
module.exports = { remoteFleetWorld,createRemoteFleetChanges,verifyRemoteFleet };

function verifyNaturalHandoffs(rows,servicePoints) {
  const handoffs = [], first = rows.find(row => row.tick === 100);
  for (const kind of ['miner','courier']) {
    const originals = first.units.filter(unit => unit.kind === kind && !unit.spawning).map(unit => unit.id), used = new Set();
    assert.ok(originals.length > 0,`fixture must recruit an initial ${kind}`);
    for (const id of originals) {
      const retired = rows.find(row => row.tick > first.tick && row.units.some(unit => unit.id === id && !unit.spawning && unit.ttl !== null && unit.ttl <= unit.retireTicks));
      assert.ok(retired,'old actor must reach its natural service retirement');
      const { x,y } = servicePoints[kind];
      const atService = unit => unit.kind === kind && !originals.includes(unit.id) && !used.has(unit.id)
        && !unit.spawning && unit.room === 'E0N1' && Math.max(Math.abs(unit.x-x),Math.abs(unit.y-y)) <= 1;
      const arrival = rows.find(row => row.tick > first.tick && row.units.some(atService));
      assert.ok(arrival && arrival.tick < retired.tick,`${kind} successor service tick ${arrival?.tick} must precede retirement ${retired.tick}`);
      const successor = arrival.units.find(atService).id;
      used.add(successor);
      const deathAt = first.tick+first.units.find(unit => unit.id === id).ttl;
      assert.ok(rows.some(row => row.tick > deathAt && !row.units.some(unit => unit.id === id)),'original must actually expire naturally');
      handoffs.push({ kind,original: id,successor,arrival: arrival.tick,retirement: retired.tick,deathAt });
    }
  }
  return handoffs;
}

function verifyContendedBirth(memory,rows) {
  const expense = memory.remoteFleetExpense;
  assert.ok(expense?.replacement,'a ready remote request must share the native spawn with the local request');
  assert.equal(expense.paidAt,expense.requestedAt,'the local request must win the contested spawn');
  assert.equal(expense.cost,150);
  assert.ok(expense.spawnFinishedAt > expense.paidAt && expense.parkedAt >= expense.spawnFinishedAt,'the local creep must be born and clear the spawn lane');
  const replacement = rows.find(row => row.tick >= expense.paidAt && row.units.some(unit => unit.id !== expense.initialMiner && unit.kind === 'miner'));
  assert.ok(replacement && replacement.tick >= expense.spawnFinishedAt,'the replacement must wait for the contested spawn to become free');
  return { ...expense,replacementBirthAt: replacement.tick };
}
