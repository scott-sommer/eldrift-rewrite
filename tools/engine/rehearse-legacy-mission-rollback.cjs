const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync,readFileSync,writeFileSync } = require('node:fs');
const { join,resolve } = require('node:path');
const { build } = require('esbuild');
const { ScreepsServer,TerrainMatrix } = require('screeps-server-mockup');
const { provenance,sampleTick } = require('./report.cjs');
const { replaceCode,packageCommand } = require('./rollback-io.cjs');

const root = join(__dirname,'../..');
const args = process.argv.slice(2);
const waveFired = args.includes('--wave-fired');
const [legacyPath,bundlePath = 'dist/main.js'] = args.filter(arg => arg !== '--wave-fired');
const oldSource = 'f2bbf7e8c44addc7c426abb5458e393c9502ff5f';
assert.ok(legacyPath,'Usage: rehearse-legacy-mission-rollback.cjs <legacy-checkout> [candidate-bundle] [--wave-fired]');
const candidate = readFileSync(resolve(bundlePath),'utf8');
const directory = mkdtempSync(join(root,'artifacts/legacy-mission-rollback-'));
const server = new ScreepsServer({ path: directory,logdir: join(directory,'logs'),port: 32147 });
const report = { provenance: provenance(root,candidate),oldSource,status: 'running',samples: [],errors: [] };
const timer = setTimeout(() => finish(new Error('Mission rollback exceeded its time limit')),90000);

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

async function legacyBundle() {
  const tree = git('ls-tree','--name-only',oldSource).split(/\r?\n/);
  const pinnedModules = {
    name: 'pinned-legacy-modules',
    setup(plugin) {
      plugin.onResolve({ filter: /^[\w.]+$/ },args => tree.includes(args.path + '.js')
        ? { path: args.path + '.js',namespace: 'legacy' } : undefined);
      plugin.onLoad({ filter: /\.js$/,namespace: 'legacy' },args => ({ contents: legacyModule(args.path),loader: 'js' }));
    },
  };
  const result = await build({ entryPoints: [join(__dirname,'legacy-mission-rollback-driver.cjs')],
    bundle: true,format: 'cjs',platform: 'neutral',target: 'es2022',write: false,plugins: [pinnedModules],
    define: { __ROLLBACK_WAVE_DELAY__: waveFired ? '6' : '100' } });
  return result.outputFiles[0].text;
}

function legacyModule(path) {
  const contents = git('show',oldSource + ':' + path);
  return path === 'controller.js' ? contents + '\nmodule.exports.evaluateScheduledAttacksForRehearsal = evaluateScheduledAttacks;\n' : contents;
}

function git(...args) {
  return execFileSync('git',['-C',legacyPath,...args],{ encoding: 'utf8',maxBuffer: 8*1024*1024 });
}

async function seed(original) {
  await server.world.reset();
  await server.world.stubWorld();
  const home = 'W0N1';
  const bot = await server.world.addBot({ username: 'Mordox',room: home,x: 20,y: 15,modules: { main: original } });
  await server.world.setTerrain(home,new TerrainMatrix());
  for (const [index,name] of ['rollback-demolition','rollback-healer'].entries()) {
    await server.world.addRoomObject(home,'creep',10,20+index,{
      user: bot.id,name,body: [{ type: index === 0 ? 'work' : 'heal',hits: 100 },{ type: 'move',hits: 100 }],
      store: {},storeCapacity: 0,hits: 200,hitsMax: 200,spawning: false,fatigue: 0,ageTime: 1500,
    });
  }
  return bot;
}

function capture(botMemory,originalPath) {
  const memoryPath = join(directory,'initial-Memory.json');
  const captured = join(directory,'capture');
  writeFileSync(memoryPath,botMemory);
  report.package = packageCommand('capture',oldSource,memoryPath,originalPath,captured);
  return captured;
}

function candidateWithImport(snapshot) {
  const manifest = {
    id: 'rollback-check',source: oldSource,memorySha256: report.package.artifacts.memory.sha256,
    plan: { id: 'rollback-route',record: snapshot.missionPlans['rollback-route'] },
    runs: [{ id: 'rollback-squad',record: snapshot.missions['rollback-squad'],options: {} }],
    schedules: [{ id: 'rollback-wave',record: snapshot.missionSchedules['rollback-wave'] }],
  };
  const code = candidate + '\nconst exercise = module.exports; module.exports = { ...exercise,loop() {' +
    'if (Memory.__cutoverResult === undefined) Memory.__cutoverResult = module.exports.missions.importLegacyCutover(' +
    JSON.stringify(manifest) + ').status; ' +
    'if (Memory.__requestWaveQuiesce && !Memory.__waveQuiesced) Memory.__waveQuiesced = {' +
    'schedule: exercise.missions.cancelMissionSchedule("rollback-wave"),' +
    'run: exercise.missions.cancelMission("rollback-wave_0") }; exercise.loop(); } };\n';
  report.instrumentedCandidateSha256 = provenance(root,code).bundleSha256;
  return code;
}

async function squad(storage,bot) {
  const units = await storage.db['rooms.objects'].find({ type: 'creep',user: bot.id });
  return units.filter(unit => unit.name.startsWith('rollback-')).sort((a,b) => a.name.localeCompare(b.name))
    .map(unit => ({ id: String(unit._id),name: unit.name,x: unit.x,y: unit.y,room: unit.room }));
}

function assertWorldIdentity(actual,expected) {
  assert.deepEqual(actual.map(({ id,name }) => [id,name]),expected.map(({ id,name }) => [id,name]));
}

async function run() {
  const original = await legacyBundle();
  const originalPath = join(directory,'legacy.js');
  writeFileSync(originalPath,original);
  const bot = await seed(original);
  const storage = server.common.storage;
  await storage.pubsub.subscribe('user:' + bot.id + '/console',event => {
    const payload = JSON.parse(event);
    if (payload.error) report.errors.push(payload.error);
  });
  await server.start();
  const tick = async (phase,count) => {
    for (let index = 0; index < count; index++) report.samples.push({ phase,...await sampleTick(server,bot) });
    assert.deepEqual(report.errors,[]);
  };
  await tick('legacy',4);
  const serialized = await bot.memory;
  const snapshot = JSON.parse(serialized);
  assert.equal(snapshot.missions['rollback-squad'].state,1);
  assert.equal(snapshot.missions['rollback-squad'].stageIndex,0);
  assert.equal(snapshot.missions['rollback-squad'].creepIds.length,2);
  const before = await squad(storage,bot);
  assert.equal(before.length,2);
  const captured = capture(serialized,originalPath);
  const timestamp = Date.now();
  await replaceCode(storage,bot,candidateWithImport(snapshot),timestamp);
  await tick('rewrite',waveFired ? 10 : 5);
  const currentMemory = await bot.memory;
  const forward = JSON.parse(currentMemory);
  assertForward(forward,snapshot);
  const after = await squad(storage,bot);
  assertWorldIdentity(after,before);
  assert.ok(after.every((unit,index) => unit.x > before[index].x));
  const currentPath = join(directory,'current-Memory.json');
  writeFileSync(currentPath,currentMemory);
  report.waveCheck = packageCommand('inspect-missions',captured,currentPath,
    String(await server.world.gameTime),'rollback-check');
  if (waveFired) {
    assert.equal(report.waveCheck.status,'reconciliation-required');
    const [wave] = report.waveCheck.schedules;
    assert.equal(wave.id,'rollback-wave');
    assert.equal(wave.status,'wave-launched');
    assert.deepEqual(wave.runs,['rollback-wave_0']);
    assert.equal(wave.lastRun,'rollback-wave_0');
    assert.equal(wave.currentWave,1);
    assert.equal(wave.currentDue,snapshot.missionSchedules['rollback-wave'].targetTime+50);
    const quiesced = await quiesceFiredWave(storage,bot,captured,forward,wave,tick);
    const recovery = await resumeLegacyAfterWave(storage,bot,captured,quiesced,wave,timestamp,tick);
    report.observed = { before,after,quiesced,recovery,cutoverResult: forward.__cutoverResult,rawRestoreAttempted: false };
    return;
  }
  assert.equal(report.waveCheck.status,'pending-waves-only');
  const recovered = join(directory,'restore');
  assert.deepEqual(packageCommand('restore',captured,recovered),report.package);
  const recoveredMemory = readFileSync(join(recovered,'Memory.json'),'utf8');
  const memoryKey = storage.env.keys.MEMORY + bot.id;
  await storage.env.set(memoryKey,recoveredMemory);
  assert.equal(await bot.memory,serialized);
  await replaceCode(storage,bot,readFileSync(join(recovered,'main.js'),'utf8'),timestamp+1);
  assert.deepEqual(await squad(storage,bot),after);
  await tick('restored',8);
  const last = await squad(storage,bot);
  const final = JSON.parse(await bot.memory);
  assertRestored(final,snapshot,after,last);
  await tick('restored',20);
  const progressed = JSON.parse(await bot.memory);
  const stage = progressed.missions['rollback-squad']?.stageIndex;
  assert.ok(stage === 1 || stage === undefined,'The restored controller must advance beyond the captured Rally');
  report.observed = { before,after,last,legacyTicksResumed: final.rollbackFixture.legacyTicks.slice(snapshot.rollbackFixture.legacyTicks.length),
    cutoverResult: forward.__cutoverResult,restoredStage: stage ?? "completed",rollbackMemoryByteExact: true,worldRewound: false };
}

async function quiesceFiredWave(storage,bot,captured,forward,wave,tick) {
  assert.equal(wave.recordedCreeps.length,1);
  assert.equal(wave.spawnRequests.length,1);
  const name = wave.recordedCreeps[0].name;
  const objects = storage.db['rooms.objects'];
  const before = await objects.findOne({ type: 'creep',name,user: bot.id });
  assert.ok(before?.spawning,'Expected an engine-owned spawn already in progress');
  await storage.env.set(storage.env.keys.MEMORY + bot.id,JSON.stringify({ ...forward,__requestWaveQuiesce: true }));
  await tick('quiescing',20);
  const raw = await bot.memory;
  const memory = JSON.parse(raw);
  assert.deepEqual(memory.__waveQuiesced,{ schedule: true,run: true });
  const path = join(directory,'quiesced-Memory.json');
  writeFileSync(path,raw);
  const check = packageCommand('inspect-missions',captured,path,String(await server.world.gameTime),'rollback-check');
  assert.equal(check.status,'reconciliation-required');
  assert.deepEqual(check.schedules[0].recordedCreeps,[]);
  assert.deepEqual(check.schedules[0].spawnRequests,[]);
  const after = await objects.findOne({ type: 'creep',name,user: bot.id });
  assert.equal(after?._id,before._id);
  assert.equal(after.spawning,false);
  assert.ok(!await objects.findOne({ type: 'creep',name: wave.spawnRequests[0].name,user: bot.id }));
  return { releasedCreep: name,cancelledRequest: wave.spawnRequests[0].name,check };
}

async function resumeLegacyAfterWave(storage,bot,captured,quiesced,wave,timestamp,tick) {
  const currentTick = Number(await server.world.gameTime);
  const directoryPath = join(directory,'reconciled');
  const recovery = packageCommand('prepare-mission-recovery',captured,join(directory,'quiesced-Memory.json'),
    String(currentTick),'rollback-check',directoryPath);
  assert.deepEqual(recovery.changes,[{ id: wave.id,action: 'advance-recurring',lastRun: wave.lastRun,
    wave: wave.currentWave,targetTime: wave.currentDue }]);
  const bytes = readFileSync(join(directoryPath,'Memory.json'),'utf8');
  const memory = JSON.parse(bytes);
  assert.equal(memory.missionSchedules[wave.id].wave,1);
  assert.equal(memory.eldrift,undefined);
  const objects = storage.db['rooms.objects'];
  const retired = await objects.findOne({ type: 'creep',name: quiesced.releasedCreep,user: bot.id });
  assert.ok(retired && !retired.spawning);
  await storage.env.set(storage.env.keys.MEMORY + bot.id,bytes);
  assert.equal(await bot.memory,bytes);
  await replaceCode(storage,bot,readFileSync(join(directoryPath,'main.js'),'utf8'),timestamp+1);
  await tick('recovered-before-due',wave.currentDue-currentTick);
  const waiting = JSON.parse(await bot.memory);
  assert.equal(waiting.missionSchedules[wave.id].wave,1);
  assert.ok(!waiting.missions['rollback-wave_0'] && !waiting.missions['rollback-wave_1']);
  await tick('recovered-due',2);
  const resumed = JSON.parse(await bot.memory);
  const launched = resumed.spawnTasks.filter(task => task.memory?.missionId?.startsWith('rollback-wave_'));
  assert.deepEqual(launched.map(task => task.memory.missionId),['rollback-wave_1','rollback-wave_1']);
  assert.equal(resumed.missionSchedules[wave.id].wave,2);
  assert.equal(resumed.missionSchedules[wave.id].targetTime,wave.currentDue+50);
  assert.equal((await objects.findOne({ type: 'creep',name: quiesced.releasedCreep,user: bot.id }))?._id,retired._id);
  return { package: recovery,queuedMissionIds: launched.map(task => task.memory.missionId),
    resumedWave: resumed.missionSchedules[wave.id].wave,resumedDue: resumed.missionSchedules[wave.id].targetTime };
}

function assertForward(forward,snapshot) {
  assert.equal(forward.__cutoverResult,'imported');
  const records = forward.eldrift.records;
  assert.equal(records['missions/runs'].data[0].progress.phase,'0');
  assert.deepEqual(records['missions/runs'].data[0].roster.map(member => member.legacyUnit.name).sort(),['rollback-demolition','rollback-healer']);
  const schedule = records['missions/schedules'].data.items[0];
  if (waveFired) {
    assert.equal(schedule.wave,1);
    assert.equal(schedule.lastRun,'rollback-wave_0');
  } else assert.equal(schedule.nextAt,snapshot.missionSchedules['rollback-wave'].targetTime);
  assert.equal(forward.creeps['rollback-demolition'].population.owner,'mission-run:rollback-squad:0');
  assert.deepEqual(forward.missions,snapshot.missions);
  assert.deepEqual(forward.missionSchedules,snapshot.missionSchedules);
}

function assertRestored(final,snapshot,after,last) {
  assert.deepEqual(final.__rollbackSentinel,snapshot.__rollbackSentinel);
  assert.equal(final.__cutoverResult,undefined);
  assert.equal(final.eldrift,undefined);
  assert.equal(final.creeps['rollback-demolition'].population,undefined);
  assert.deepEqual(final.missionSchedules,snapshot.missionSchedules);
  assert.equal(final.rollbackFixture.legacyTicks.length,snapshot.rollbackFixture.legacyTicks.length+8);
  assertWorldIdentity(last,after);
  assert.ok(last.every((unit,index) => unit.x > after[index].x));
}

server.on('error',finish);
run().then(() => finish(),finish);
