import { loop as botLoop,missions } from '../../src/main';

const legacyNames = ['legacy-member-0','legacy-member-1'];
interface Report { adoption?: string[]; intake?: string[]; beta?: string; cancelled?: boolean; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { missionRunReport?: Report };
  const report = memory.missionRunReport ??= { rows: [] };
  if (Game.time === 1) {
    new RoomPosition(6,24,'E0N1').createFlag('Miss:arrival:0:Rally');
    new RoomPosition(10,24,'E0N1').createFlag('Miss:arrival:1:Form:dh:1');
    new RoomPosition(6,24,'E0N1').createFlag('Miss:long:0:Rally');
    new RoomPosition(40,24,'E0N1').createFlag('Miss:long:1:Form:dh:1');
    new RoomPosition(6,24,'E0N1').createFlag('Miss:unimplemented:0:Train:unknown');
  }
  if (Game.time === 1) seedLegacyTags();
  botLoop();
  if (Game.time === 2) report.adoption = importLegacy();
  const console = Game as Game & { spawnMission: typeof missions.spawnMission };
  const options = { rooms: ['W0N1'],lifetime: 1000 };
  if (Game.time === 2) report.intake = [
    missions.createMissionPlan('arrival').status,
    missions.createMissionPlan('long').status,
    missions.createMissionPlan('unimplemented').status,
    console.spawnMission('unimplemented','refused',options),
    console.spawnMission('arrival','alpha',options),
    console.spawnMission('arrival','alpha',options),
  ];
  const runs = missions.inspectRuns();
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:') && !legacyNames.includes(unit.name));
  if (!report.beta && runs.some(run => run.id === 'alpha' && run.status === 'completed') && !units.length) {
    report.beta = console.spawnMission('long','beta',options);
  }
  if (!report.cancelled && runs.some(run => run.id === 'beta' && run.status === 'active' && run.progress.phase === '1')) {
    report.cancelled = missions.cancelMission('beta');
  }
  const adopted = runs.find(run => run.id === 'legacy-run');
  report.rows.push({ tick: Game.time,energy: Game.rooms.W0N1?.energyAvailable,runs: runs.filter(run => run.id !== 'legacy-run').map(run => ({ id: run.id,status: run.status,phase: run.progress.phase })),
    units: units.map(unit => ({ owner: unit.memory.population!.owner,room: unit.room.name,x: unit.pos.x,y: unit.pos.y,spawning: unit.spawning })),
    adopted: adopted && { status: adopted.status,
      phase: adopted.progress.phase },
    adoptedUnits: Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:legacy-run:'))
      .map(unit => unit.name).sort(),
    released: Object.values(Game.creeps).filter(unit => !unit.memory.population && unit.name !== 'observer' && !legacyNames.includes(unit.name)).length });
}

function seedLegacyTags() {
  legacyNames.forEach((name,index) => {
    const unit = Game.creeps[name];
    if (unit) Object.assign(unit.memory,{ missionId: 'legacy-run',role: index ? 'H' : 'D',homeRoom: 'W0N1' });
  });
}

function importLegacy() {
  const rally = { roomName: 'W0N1',x: 44,y: 44 }, form = { roomName: 'E0N1',x: 24,y: 24 };
  const plan = { type: 1,formations: [{ id: 'dh',direction: 1 }],stages: [
    { type: 0,options: { pos: rally,range: 2 },passCriteria: { type: 0,options: { pos: rally,range: 4 } } },
    { type: 1,options: { pos: form,formationIndex: 0 },passCriteria: { type: 2,options: { pos: form } } },
  ] };
  const source = { id: 'legacy-run',missionPlanId: 'legacy-plan',state: 1,type: 1,stageIndex: 1,spawnRooms: ['W0N1'],creepIds: legacyNames };
  return [
    missions.importLegacyRun(source.id,{ ...source,creepIds: [legacyNames[0]] },plan,{}).status,
    missions.importLegacyRun(source.id,source,plan,{}).status,
    missions.importLegacyRun(source.id,source,plan,{}).status,
  ];
}
