import { loop as botLoop,missions } from '../../src/main';

interface Report { launch?: string; blockedLaunch?: string; rows: unknown[] }

export function loop() {
  const controller = Game.rooms.E0N1!.controller!;
  const memory = Memory as Memory & { missionControllerRun?: Report };
  const report = memory.missionControllerRun ??= { rows: [] };
  if (Game.time === 1) {
    controller.pos.createFlag('Miss:claim-sign:0:Claim');
    controller.pos.createFlag('Miss:claim-sign:1:Sign');
    controller.pos.createFlag('Miss:conflict:0:Sign');
  }
  botLoop();
  if (Game.time === 2) {
    missions.createMissionPlan('claim-sign');
    missions.createMissionPlan('conflict');
    report.launch = missions.spawnMission('claim-sign','first',{ rooms: ['W0N1'],signText: 'Eldrift mission verified' });
  }
  const runs = missions.inspectRuns();
  if (!report.blockedLaunch && runs.some(run => run.id === 'first' && run.status === 'completed')) {
    report.blockedLaunch = missions.spawnMission('conflict','second',{ rooms: ['W0N1'],signText: 'This must not replace the sign' });
  }
  report.rows.push({ tick: Game.time,owned: controller.my,sign: controller.sign?.text ?? null,
    runs: runs.map(run => ({ id: run.id,status: run.status,phase: run.progress.phase,failure: run.failure })),
    units: Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:'))
      .map(unit => ({ owner: unit.memory.population!.owner,room: unit.room.name,spawning: unit.spawning,claim: unit.body.some(part => part.type === CLAIM) })) });
}
