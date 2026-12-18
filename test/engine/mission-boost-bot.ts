import { loop as botLoop,missions } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createBoostRequests } from '../../src/features/industry/boosts/store';

interface Report { launch: Record<string,string>; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { missionBoostRun?: Report };
  const report = memory.missionBoostRun ??= { launch: {},rows: [] };
  if (Game.time === 1) {
    new RoomPosition(6,24,'E0N1').createFlag('Miss:boost:0:Rally');
    new RoomPosition(8,24,'E0N1').createFlag('Miss:boost:1:Form:dh:1');
  }
  botLoop();
  const runs = missions.inspectRuns();
  const jobs = createBoostRequests(createMemoryPort(() => Memory)).read().filter(job => job.request.owner.startsWith('mission-run:'));
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:'));
  if (Game.time === 2) {
    missions.createMissionPlan('boost');
    report.launch.funded = missions.spawnMission('boost','funded',{ rooms: ['W0N1'],boostLevel: 1,boostTier: 1,boostTimeout: 110,boostRequired: true });
  }
  if (!units.length && runs.some(run => run.id === 'funded' && run.status === 'completed') && !report.launch.shortage) {
    report.launch.shortage = missions.spawnMission('boost','shortage',{ rooms: ['W0N1'],boostLevel: 1,boostTier: 2,boostTimeout: 12,boostRequired: true });
  }
  if (!units.length && runs.some(run => run.id === 'shortage' && run.status === 'failed') && !report.launch.optional) {
    report.launch.optional = missions.spawnMission('boost','optional',{ rooms: ['W0N1'],boostLevel: 1,boostTier: 2,boostTimeout: 12 });
  }
  report.rows.push({ tick: Game.time,runs: runs.map(run => ({ id: run.id,status: run.status,phase: run.progress.phase,failure: run.failure })),
    jobs: jobs.map(job => ({ owner: job.request.owner,status: job.status,ack: job.acknowledged })),
    units: units.map(unit => ({ owner: unit.memory.population!.owner,room: unit.room.name,spawning: unit.spawning,
      boosts: unit.body.flatMap(part => part.boost ? [part.boost] : []) })) });
}
