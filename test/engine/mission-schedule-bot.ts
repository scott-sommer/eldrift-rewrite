import { loop as botLoop,missions } from '../../src/main';

interface Report { results: unknown[]; rows: unknown[]; importResults?: string[] }

export function loop() {
  const memory = Memory as Memory & { scheduleRun?: Report };
  const report = memory.scheduleRun ??= { results: [],rows: [] };
  if (Game.time === 1) new RoomPosition(9,23,'E0N1').createFlag('Miss:delayed:0:Rally');
  botLoop();
  const console = Game as Game & { scheduleAttack: typeof missions.scheduleAttack };
  if (Game.time === 2) report.results.push(
    missions.createMissionPlan('delayed').status,
    console.scheduleAttack(12,'delayed','once',20,['W0N1']),
    console.scheduleAttack(18,'delayed','repeat',20,['W0N1'],0,25),
    console.scheduleAttack(30,'delayed','pre-cancel',20,['W0N1']),
    console.scheduleAttack(16,'delayed','collision',20,['W0N1']),
  );
  if (Game.time === 5) report.results.push(missions.spawnMission('delayed','collision',{ rooms: ['W0N1'] }));
  if (Game.time === 6) Game.flags['Miss:delayed:0:Rally']?.setPosition(new RoomPosition(20,20,'W0N1'));
  if (Game.time === 8) report.results.push(missions.createMissionPlan('delayed').status);
  if (Game.time === 9) {
    report.results.push(missions.cancelMissionSchedule('pre-cancel'));
    const record = { targetTime: 19,missionPlan: 'delayed',options: { rooms: ['W0N1'],priority: 30 },recurring: 25,wave: 7 };
    report.importResults = [
      missions.importLegacySchedule('migrated',record).status,
      missions.importLegacySchedule('migrated',record).status,
      missions.importLegacySchedule('past',{ ...record,targetTime: 5 }).status,
    ];
  }
  if (Game.time === 60) report.results.push(missions.cancelMissionSchedule('repeat'));
  const runs = missions.inspectRuns(), schedules = missions.inspectMissionSchedules();
  report.rows.push({ tick: Game.time,runs: runs.map(run => ({ id: run.id,status: run.status,room: run.plan.stages[0]!.position.room,origin: run.origin })),
    schedules: schedules.map(schedule => ({ id: schedule.id,status: schedule.status,nextAt: schedule.nextAt,wave: schedule.wave,lastRun: schedule.lastRun,error: schedule.error })) });
}
