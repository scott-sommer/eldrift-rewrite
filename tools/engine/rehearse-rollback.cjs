const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { ScreepsServer, TerrainMatrix } = require('screeps-server-mockup');
const { provenance, sampleTick } = require('./report.cjs');

const root = join(__dirname, '../..');
const [oldSource, oldPath, currentPath = 'dist/main.js'] = process.argv.slice(2);
assert.match(oldSource ?? '', /^[a-f0-9]{40}$/);
assert.ok(oldPath, 'Provide the matched previous packaged CommonJS bundle');
const original = readFileSync(oldPath, 'utf8');
const candidate = readFileSync(currentPath, 'utf8');
assert.notEqual(original, candidate, 'Rehearsal requires distinct production bundles');
const directory = mkdtempSync(join(root, 'artifacts/native-rollback-'));
const server = new ScreepsServer({ path: directory, logdir: join(directory, 'logs'), port: 32147 });
const report = { provenance: provenance(root, candidate), oldSource, oldBundle: provenance(root, original).bundleSha256,
  status: 'running', samples: [], errors: [] };
const timer = setTimeout(() => finish(new Error('Native rollback exceeded its time limit')), 90000);

function finish(error) {
  if (report.status !== 'running') return;
  clearTimeout(timer);
  report.status = error ? 'failed' : 'passed';
  if (error) report.failure = String(error.stack ?? error);
  try { writeFileSync(join(directory, 'evidence.json'), JSON.stringify(report, null, 2)); }
  finally { server.stop(); }
  console.log('ENGINE_EVIDENCE ' + join(directory, 'evidence.json'));
  if (error) console.error(error);
  process.exit(error ? 1 : 0);
}

async function replaceCode(storage, bot, code, timestamp) {
  await storage.db['users.code'].update({ user: bot.id }, { $set: { modules: { main: code }, timestamp } });
  await storage.env.del('scrScriptCachedData:' + bot.id);
  assert.equal((await storage.db['users.code'].findOne({ user: bot.id })).modules.main, code);
}

function packageCommand(...args) {
  return JSON.parse(execFileSync(process.execPath, [join(root, 'tools/memory/rollback-package.mjs'), ...args], { encoding: 'utf8' }));
}

async function run() {
  await server.world.reset();
  await server.world.stubWorld();
  const bot = await server.world.addBot({ username: 'eldrift-rollback', room: 'W0N1', x: 15, y: 15, modules: { main: original } });
  await server.world.setTerrain('W0N1', new TerrainMatrix());
  const storage = server.common.storage;
  await storage.pubsub.subscribe('user:' + bot.id + '/console', event => {
    const payload = JSON.parse(event);
    if (payload.error) report.errors.push(payload.error);
  });
  await server.start();
  const tick = async (phase, count) => {
    for (let i = 0; i < count; i++) report.samples.push({ phase, ...await sampleTick(server, bot) });
  };
  await tick('previous', 6);
  const snapshot = JSON.parse(await bot.memory);
  snapshot.__rollbackSentinel = { keep: true };
  snapshot.eldrift.records['operator/config'].data.empire = { backgroundEnabled: false };
  const memoryKey = storage.env.keys.MEMORY + bot.id;
  await storage.env.set(memoryKey, JSON.stringify(snapshot));
  const memoryPath = join(directory, 'initial-Memory.json');
  writeFileSync(memoryPath, await bot.memory);
  const captured = join(directory, 'capture'), recovered = join(directory, 'restore');
  report.package = packageCommand('capture', oldSource, memoryPath, oldPath, captured);
  const timestamp = Date.now();
  await replaceCode(storage, bot, candidate, timestamp);
  await tick('candidate', 6);
  const forward = JSON.parse(await bot.memory);
  assert.deepEqual(forward.__rollbackSentinel, snapshot.__rollbackSentinel);
  forward.__candidateOnly = true;
  await storage.env.set(memoryKey, JSON.stringify(forward));
  assert.deepEqual(packageCommand('restore', captured, recovered), report.package);
  const recoveredMemory = readFileSync(join(recovered, 'Memory.json'), 'utf8');
  await storage.env.set(memoryKey, recoveredMemory);
  assert.equal(await bot.memory, recoveredMemory);
  await replaceCode(storage, bot, readFileSync(join(recovered, 'main.js'), 'utf8'), timestamp + 1);
  await tick('restored', 10);
  const final = JSON.parse(await bot.memory);
  assert.deepEqual(final.__rollbackSentinel, snapshot.__rollbackSentinel);
  assert.equal(final.eldrift.records['operator/config'].data.empire.backgroundEnabled, false);
  assert.equal(final.__candidateOnly, undefined);
  const spawns = await storage.db['rooms.objects'].find({ room: 'W0N1', type: 'spawn', user: bot.id });
  assert.equal(spawns.length, 1, 'The owned room and spawn must survive the code and Memory restore');
  assert.deepEqual(report.errors, []);
  report.retained = { operatorSetting: false, unrelatedMemory: true, ownedSpawns: spawns.length };
}

server.on('error', finish);
run().then(() => finish(), finish);
