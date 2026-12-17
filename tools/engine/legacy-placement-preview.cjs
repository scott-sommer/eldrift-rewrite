const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { ScreepsServer, TerrainMatrix } = require('screeps-server-mockup');
const { provenance, sampleTick } = require('./report.cjs');

const root = join(__dirname, '../..');
const main = readFileSync(join(root, 'dist/main.js'), 'utf8');
const directory = mkdtempSync(join(root, 'artifacts/legacy-placement-native-'));
const server = new ScreepsServer({ path: directory, logdir: join(directory, 'logs'), port: 32147 });
const report = { provenance: provenance(root, main), status: 'running', samples: [], errors: [] };
const timer = setTimeout(() => finish(new Error('Legacy placement preview timed out')), 60000);

function exercisePreview() {
  const room = Game.rooms.W0N1;
  const source = room.find(FIND_SOURCES)[0];
  const free = [21, 22, 23, 24].map(x => new RoomPosition(x, 23, room.name))
    .find(pos => !pos.lookFor(LOOK_STRUCTURES).length && !pos.lookFor(LOOK_SOURCES).length && !pos.lookFor(LOOK_MINERALS).length);
  const order = pos => ({ t: 'road', source: 'flag', pos: { x: pos.x, y: pos.y, roomName: room.name }, level: 1, priority: -1000 });
  const observe = pos => {
    Memory.build = { W0N1: { road: [order(pos)] } };
    const before = JSON.stringify(Memory);
    const result = module.exports.construction.previewLegacy(room.name);
    return { result, unchanged: JSON.stringify(Memory) === before };
  };
  const usable = observe(free), { planRevision, intent } = usable.result;
  const operator = module.exports.construction;
  const before = JSON.stringify(Memory.eldrift?.records['planning/W0N1']);
  const stale = operator.stageLegacy(room.name, planRevision + 1, intent);
  const changed = operator.stageLegacy(room.name, planRevision, 'changed-preview');
  const staged = operator.stageLegacy(room.name, planRevision, intent);
  const repeat = operator.stageLegacy(room.name, planRevision, intent);
  const planUnchanged = before === JSON.stringify(Memory.eldrift?.records['planning/W0N1']);
  Memory.__legacyPreview = { usable, fixed: observe(source.pos), stale, changed, staged, repeat, planUnchanged };
}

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

async function run() {
  await server.world.reset();
  await server.world.stubWorld();
  const fixture = '\nconst runMain = module.exports.loop; module.exports = { ...module.exports, loop: () => { runMain(); if (!Memory.__legacyPreview) (' + exercisePreview.toString() + ')(); } };';
  const bot = await server.world.addBot({ username: 'eldrift-placement', room: 'W0N1', x: 15, y: 15, modules: { main: main + fixture } });
  await server.world.setTerrain('W0N1', new TerrainMatrix());
  const storage = server.common.storage;
  await storage.pubsub.subscribe('user:' + bot.id + '/console', event => {
    const payload = JSON.parse(event);
    if (payload.error) report.errors.push(payload.error);
  });
  await server.start();
  for (let index = 0; index < 3; index++) report.samples.push(await sampleTick(server, bot));
  report.preview = JSON.parse(await bot.memory).__legacyPreview;
  assert.deepEqual(report.errors, []);
  assert.equal(report.preview.usable.unchanged, true);
  assert.equal(report.preview.fixed.unchanged, true);
  assert.equal(report.preview.usable.result.validation.ok, true);
  assert.equal(report.preview.fixed.result.validation.phase, 'placement');
  assert.ok(report.preview.fixed.result.validation.details.some(detail => detail.endsWith(':fixed-object')));
  assert.equal(report.preview.stale.status, 'stale');
  assert.equal(report.preview.changed.status, 'changed');
  assert.equal(report.preview.staged.status, 'staged');
  assert.equal(report.preview.staged.changed, true);
  assert.equal(report.preview.repeat.changed, false);
  assert.equal(report.preview.planUnchanged, true);
  const sites = await storage.db['rooms.objects'].find({ room: 'W0N1', type: 'constructionSite', user: bot.id });
  assert.equal(sites.length, 0);
  report.constructionSites = sites.length;
}

server.on('error', finish);
run().then(() => finish(), finish);
