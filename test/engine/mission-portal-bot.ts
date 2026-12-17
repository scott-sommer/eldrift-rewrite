import { loop as botLoop,missions } from '../../src/main';

interface Report { launch?: string; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { portalRun?: Report };
  const report = memory.portalRun ??= { rows: [] };
  if (Game.time === 1) {
    new RoomPosition(6,24,'E1N1').createFlag('Miss:portal-run:0:Portal');
    new RoomPosition(8,24,'E1N1').createFlag('Miss:portal-run:1:Form:dh:1');
  }
  botLoop();
  if (Game.time === 2) {
    missions.createMissionPlan('portal-run');
    report.launch = missions.spawnMission('portal-run','port',{ rooms: ['W0N1'] });
  }
  const run = missions.inspectRuns().find(item => item.id === 'port');
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:port:'));
  report.rows.push({ tick: Game.time,status: run?.status,phase: run?.progress.phase,
    units: units.map(unit => ({ owner: unit.memory.population!.owner,room: unit.room.name,x: unit.pos.x,y: unit.pos.y }))
      .sort((a,b) => a.owner.localeCompare(b.owner)) });
}
