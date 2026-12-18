const assert = require('node:assert/strict');
const { mkdtempSync,readFileSync,writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { ScreepsServer,TerrainMatrix } = require('screeps-server-mockup');
const { provenance,sampleTick } = require('./report.cjs');
const { replaceCode } = require('./rollback-io.cjs');

const root = join(__dirname,'../..');
const source = readFileSync(join(root,'dist/main.js'),'utf8');
const directory = mkdtempSync(join(root,'artifacts/colony-soak-'));
const server = new ScreepsServer({ path: directory,logdir: join(directory,'logs'),port: 32147 });
const homes = ['W0N1','W0N2'];
const settings = { miningEnabled: true,miningBodyBudget: 200,logisticsEnabled: true,
  energyRequestsEnabled: true,courierSpawningEnabled: true,courierBodyBudget: 100 };
const duration = 1800;
const reloads = [600,1200];
const report = { provenance: provenance(root,source),status: 'running',duration,homes,settings,samples: [],
  inspections: [],reloads: [],errors: [] };
const timer = setTimeout(() => finish(new Error('Colony soak exceeded its time limit')),360000);

function finish(error) {
  if (report.status !== 'running') return;
  clearTimeout(timer);
  report.status = error ? 'failed' : 'passed';
  if (error) report.failure = String(error.stack ?? error);
  try { writeFileSync(join(directory,'evidence.json'),JSON.stringify(report,null,2)); }
  finally { server.stop(); }
  console.log('ENGINE_EVIDENCE ' + join(directory,'evidence.json'));
  if (error) console.error(error);
  process.exit(error ? 1 : 0);
}

async function seed() {
  await server.world.reset();
  await server.world.stubWorld();
  const bot = await server.world.addBot({ username: 'eldrift-soak',room: homes[0],x: 15,y: 15,modules: { main: source } });
  await server.world.addRoom(homes[1]);
  const { db } = await server.world.load();
  for (const room of homes) {
    await server.world.setTerrain(room,new TerrainMatrix());
    await db['rooms.objects'].removeWhere({ room,type: 'source' });
    await server.world.addRoomObject(room,'source',19,15,{ energy: 3000,energyCapacity: 3000,ticksToRegeneration: 300 });
    await server.world.addRoomObject(room,'container',18,15,{ store: {},storeCapacity: 2000,hits: 250000,hitsMax: 250000,nextDecayTime: 1000 });
  }
  await db['rooms.objects'].update({ room: homes[0],type: 'controller' },{ $set: { level: 3,downgradeTime: 20000 } });
  await server.world.addRoomObject(homes[1],'controller',22,20,{ user: bot.id,level: 3,downgradeTime: 20000 });
  await server.world.addRoomObject(homes[1],'spawn',15,15,{ user: bot.id,name: 'SoakTwo',store: { energy: 300 },
    storeCapacityResource: { energy: 300 },spawning: null,hits: 5000,hitsMax: 5000 });
  await server.driver.activateRoom(homes);
  return bot;
}

async function examine(storage,bot,tick) {
  const memory = JSON.parse(await bot.memory);
  assert.deepEqual(memory.eldrift.records['operator/config'].data.empire,settings);
  const live = await storage.db['rooms.objects'].find({ type: 'creep',user: bot.id });
  const names = new Set(live.map(unit => unit.name));
  const keys = Object.keys(memory.eldrift.records);
  const generated = /^ed-[WE][0-9]+[NS][0-9]+-[1-9][0-9]*$/;
  const isRetired = name => generated.test(name) && !names.has(name);
  const rooms = homes.map(home => {
    const units = live.filter(unit => !unit.spawning && memory.creeps?.[unit.name]?.population?.home === home);
    const owned = units.map(unit => ({ name: unit.name,owner: memory.creeps[unit.name].population.owner }));
    const records = memory.eldrift.records['logistics-requests/' + home]?.data.records ?? [];
    const confirmed = records.flatMap(record => record.receipts.map(receipt => receipt.id)).sort();
    const queue = memory.eldrift.records['spawning/' + home]?.data.requests ?? [];
    return { home,miners: owned.filter(unit => unit.owner.startsWith('mining:')).map(unit => unit.name).sort(),
      couriers: owned.filter(unit => unit.owner === 'logistics:' + JSON.stringify(home)).map(unit => unit.name).sort(),
      queued: queue.length,confirmed };
  });
  return { tick,rooms,recordCount: keys.length,registeredCreeps: Object.keys(memory.creeps ?? {}).length,
    retiredTaskRecords: keys.filter(key => key.startsWith('tasks/') && isRetired(key.slice(6))).sort(),
    retiredSpawnMemory: Object.keys(memory.creeps ?? {}).filter(isRetired).sort(),
    reloadWitness: memory.soakReload ?? null };
}

function verify(inspections) {
  const baseline = inspections.find(sample => sample.tick >= 250);
  const final = inspections.at(-1);
  for (const initial of baseline.rooms) {
    const last = final.rooms.find(room => room.home === initial.home);
    assert.ok(initial.miners.length && initial.couriers.length,'Economy did not bootstrap in ' + initial.home);
    assert.ok(last.miners.length && last.couriers.length,'Economy stalled in ' + initial.home);
    assert.ok(last.miners.every(name => !initial.miners.includes(name)),'Miners did not rotate in ' + initial.home);
    assert.ok(last.couriers.every(name => !initial.couriers.includes(name)),'Couriers did not rotate in ' + initial.home);
    const recent = inspections.filter(sample => sample.tick > final.tick-120);
    const previous = new Set(inspections.filter(sample => sample.tick <= final.tick-120)
      .flatMap(sample => sample.rooms.find(room => room.home === initial.home).confirmed));
    assert.ok(recent.some(sample => sample.rooms.find(room => room.home === initial.home).confirmed
      .some(id => !previous.has(id))),'No new observed delivery receipts in ' + initial.home);
  }
  assert.deepEqual(final.retiredTaskRecords,[],'Dead generated creeps retain task envelopes');
  assert.deepEqual(final.retiredSpawnMemory,[],'Dead generated creeps retain birth Memory');
  assert.ok(final.recordCount <= baseline.recordCount + 12,'Durable key count exceeds the bounded two-room fixture allowance');
  assert.ok(final.registeredCreeps <= baseline.registeredCreeps + 12,'Creep Memory retains too many expired identities');
}

function metrics(samples) {
  function range(key) {
    const values = samples.map(sample => sample[key]).sort((a,b) => a-b);
    return { minimum: values[0],median: values[Math.floor(values.length/2)],
      p95: values[Math.ceil(values.length*.95)-1],max: values.at(-1) };
  }
  return { count: samples.length,cpu: range('cpuMilliseconds'),wall: range('wallMilliseconds'),memory: range('memoryBytes') };
}

async function run() {
  const bot = await seed();
  const storage = server.common.storage;
  await storage.pubsub.subscribe('user:' + bot.id + '/console',event => {
    const payload = JSON.parse(event);
    if (payload.error) report.errors.push(payload.error);
  });
  await server.start();
  await storage.env.set(storage.env.keys.MEMORY + bot.id,JSON.stringify({ eldrift: { format: 1,
    records: { 'operator/config': { owner: 'operator',version: 1,data: { empire: settings } } } } }));
  const timestamp = Date.now();
  for (let index = 0; index < duration; index++) {
    if (reloads.includes(index)) {
      const marker = 'soak-' + index;
      const reloaded = source + '\nMemory.soakReload = ' + JSON.stringify(marker) + ';';
      await replaceCode(storage,bot,reloaded,timestamp+index);
      report.reloads.push({ index,marker,bundleSha256: provenance(root,reloaded).bundleSha256 });
    }
    const sample = await sampleTick(server,bot);
    report.samples.push(sample);
    assert.deepEqual(report.errors,[]);
    if (index % 25 === 0 || index === duration-1) {
      const inspection = await examine(storage,bot,sample.tick);
      if (reloads.includes(index)) assert.equal(inspection.reloadWitness,'soak-' + index);
      report.inspections.push(inspection);
    }
    if ((index+1) % 300 === 0) console.log('SOAK_PROGRESS ' + (index+1) + '/' + duration);
  }

  report.windows = { bootstrap: metrics(report.samples.slice(0,250)),
    earlySteady: metrics(report.samples.slice(250,550)),lateSteady: metrics(report.samples.slice(-300)),
    reloads: reloads.map(index => metrics(report.samples.slice(index,index+5))) };
  verify(report.inspections);
}

server.on('error',finish);
run().then(() => finish(),finish);
