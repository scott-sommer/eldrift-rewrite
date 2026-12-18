import { createMissionScheduleOperator } from '../../src/app/missions/schedule-operator';
import { createMissionPlanStore } from '../../src/features/missions/plan-store';
import { afterEach,expect,test,vi } from 'vitest';
import { createMissionScheduler } from '../../src/app/missions/schedule-runtime';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import type { MissionRun } from '../../src/features/missions/run-model';
import { createMissionRunStore } from '../../src/features/missions/run-store';
import { createMissionScheduleStore } from '../../src/features/missions/schedule-store';

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const home = 'W0N1', memory = {};
  const game = { time: 10,rooms: { [home]: { controller: { my: true },energyCapacityAvailable: 300 } },creeps: {} };
  vi.stubGlobal('Game',game);
  const port = createMemoryPort(() => memory);
  const template: MissionRun = { id: 'routine',plan: { id: 'route',stages: [{ kind: 'Rally',position: { room: home,x: 20,y: 20 } }] },
    priority: 20,roster: [{ home,role: 'S' }],status: 'active',progress: { phase: '0',wakeAt: 1,retries: 0,expiresAt: 101 } };
  const schedules = createMissionScheduleStore(port), runs = createMissionRunStore(port);
  expect(schedules.add({ id: 'routine',nextAt: 10,interval: 5,template })).toBe('scheduled');
  return { game,port,runs,schedules,template };
}

test('an existing wave with the same origin settles a replay without duplicate recruitment', () => {
  const { port,runs,schedules,template } = fixture();
  const origin = { schedule: 'routine',generation: schedules.read()[0]!.generation,wave: 0 };
  expect(runs.start({ ...template,id: 'routine_0',origin })).toBe('started');
  createMissionScheduler(port)();
  expect(runs.read()).toHaveLength(1);
  expect(schedules.read()[0]).toMatchObject({ wave: 1,nextAt: 15,lastRun: 'routine_0' });
  createMissionScheduler(port)();
  expect(runs.read()).toHaveLength(1);
});

test('a full run store defers the wave and retries with a fresh execution deadline', () => {
  const { game,port,runs,schedules,template } = fixture();
  for (let i = 0; i < 32; i++) expect(runs.start({ ...template,id: 'busy-' + i })).toBe('started');
  createMissionScheduler(port)();
  expect(schedules.read()[0]).toMatchObject({ wave: 0,nextAt: 10,retryAt: 35 });
  expect(runs.cancel('busy-0')).toBe(true);
  expect(runs.forget('busy-0')).toBe(true);
  game.time = 34;
  createMissionScheduler(port)();
  expect(runs.read().some(run => run.id === 'routine_0')).toBe(false);
  game.time = 35;
  createMissionScheduler(port)();
  expect(runs.read().find(run => run.id === 'routine_0')?.progress).toMatchObject({ wakeAt: 35,expiresAt: 135 });
  expect(schedules.read()[0]).toMatchObject({ wave: 1,nextAt: 40,retryAt: 0 });
});

test('capacity pressure removes only an older released recurring wave', () => {
  const { game,port,runs,schedules,template } = fixture();
  for (const [tick,id] of [[10,'routine_0'],[15,'routine_1']] as const) {
    const schedule = schedules.read()[0]!;
    expect(runs.start({ ...template,id,origin: { schedule: schedule.id,generation: schedule.generation,wave: schedule.wave } })).toBe('started');
    expect(runs.cancel(id)).toBe(true);
    expect(schedules.settle(schedule,tick,{ status: 'launched',id })).toBe(true);
  }
  for (let i = 0; i < 30; i++) expect(runs.start({ ...template,id: 'busy-' + i })).toBe('started');
  game.time = 20;
  createMissionScheduler(port)();
  expect(runs.read()).toHaveLength(32);
  expect(runs.read().some(run => run.id === 'routine_0')).toBe(false);
  expect(runs.read().some(run => run.id === 'routine_1')).toBe(true);
  expect(runs.read().some(run => run.id === 'routine_2')).toBe(true);
});

test('a past legacy schedule needs a reviewed future tick and keeps its one-shot identity', () => {
  const { game,port,runs,schedules,template } = fixture();
  createMissionPlanStore(port).save(template.plan);
  const operator = createMissionScheduleOperator(port);
  const legacy = { missionPlan: template.plan.id,targetTime: 9,options: { rooms: ['W0N1'],priority: 40 },recurring: -1 };
  expect(operator.importLegacySchedule('saved',legacy)).toEqual({ status: 'review-due-tick',originalTick: 9 });
  expect(operator.importLegacySchedule('saved',{ ...legacy,recurring: 0 },12).status).toBe('invalid-legacy-schedule');
  expect(operator.previewLegacySchedule('saved',legacy,12)).toMatchObject({
    status: 'ready',originalTick: 9,wave: 0,draft: { nextAt: 12,interval: 0 },
  });
  expect(schedules.read()).toHaveLength(1);
  expect(operator.importLegacySchedule('saved',legacy,12).status).toBe('scheduled');
  createMissionScheduler(port)();
  expect(runs.read().some(run => run.id === 'saved')).toBe(false);
  game.time = 12;
  createMissionScheduler(port)();
  expect(runs.read().find(run => run.id === 'saved')).toMatchObject({ priority: 40,origin: { wave: 0 } });
  expect(schedules.read().find(schedule => schedule.id === 'saved')).toMatchObject({ status: 'launched',lastRun: 'saved' });
});
