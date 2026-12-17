import { loop as botLoop,missions } from '../../src/main';

interface Report { intake?: string[]; beta?: string; cancelled?: boolean; rows: unknown[] }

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
  botLoop();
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
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:'));
  if (!report.beta && runs.some(run => run.id === 'alpha' && run.status === 'completed') && !units.length) {
    report.beta = console.spawnMission('long','beta',options);
  }
  if (!report.cancelled && runs.some(run => run.id === 'beta' && run.status === 'active' && run.progress.phase === '1')) {
    report.cancelled = missions.cancelMission('beta');
  }
  report.rows.push({ tick: Game.time,energy: Game.rooms.W0N1?.energyAvailable,runs: runs.map(run => ({ id: run.id,status: run.status,phase: run.progress.phase })),
    units: units.map(unit => ({ owner: unit.memory.population!.owner,room: unit.room.name,x: unit.pos.x,y: unit.pos.y,spawning: unit.spawning })),
    released: Object.values(Game.creeps).filter(unit => !unit.memory.population && unit.name !== 'observer').length });
}
