import { loop as botLoop,missions } from '../../src/main';

interface Report { launch?: string; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { trainRun?: Report };
  const report = memory.trainRun ??= { rows: [] };
  if (Game.time === 1) {
    new RoomPosition(41,24,'W0N1').createFlag('Miss:convoy:0:Form:dh2:1');
    new RoomPosition(16,24,'E0N1').createFlag('Miss:convoy:1:Train:dh2');
  }
  botLoop();
  if (Game.time === 2) {
    missions.createMissionPlan('convoy');
    report.launch = missions.spawnMission('convoy','train',{ rooms: ['W0N1'] });
  }
  const run = missions.inspectRuns().find(item => item.id === 'train');
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:train:'));
  report.rows.push({ tick: Game.time,status: run?.status,phase: run?.progress.phase,
    units: units.map(unit => ({ name: unit.name,owner: unit.memory.population!.owner,room: unit.room.name,
      x: unit.pos.x,y: unit.pos.y,fatigue: unit.fatigue })).sort((a,b) => a.owner.localeCompare(b.owner)) });
}
