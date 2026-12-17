import { expect,test } from 'vitest';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createMissionRunStore } from '../../src/features/missions/run-store';
import type { MissionRun } from '../../src/features/missions/run-model';

function fixture() {
  const position = { room: 'W0N1',x: 10,y: 10 };
  const run: MissionRun = {
    id: 'run',plan: { id: 'plan',stages: [{ kind: 'Rally',position },{ kind: 'Rally',position }] },
    priority: 20,roster: [{ home: position.room,role: 'S' }],status: 'active',
    progress: { phase: '0',wakeAt: 1,expiresAt: 100,retries: 0 },
  };
  const memory = {}, port = createMemoryPort(() => memory);
  return { run,port,store: createMissionRunStore(port) };
}

test('an active mission snapshots its plan and resumes the saved phase across new stores', () => {
  const { run,port,store } = fixture();
  expect(store.start(run)).toBe('started');
  expect(store.start(run)).toBe('duplicate-id');
  run.plan.stages[0]!.position.x = 40;
  expect(store.read()[0]!.plan.stages[0]!.position.x).toBe(10);
  expect(store.checkpoint(run.id,'0',{ ...run.progress,phase: '1' },'active')).toBe(true);
  const reloaded = createMissionRunStore(port);
  expect(reloaded.read()[0]!.progress.phase).toBe('1');
  expect(reloaded.checkpoint(run.id,'0',run.progress,'completed')).toBe(false);
  expect(reloaded.forget(run.id)).toBe(false);
});

test('cancellation prevents later ticks reopening the run and permits archive removal', () => {
  const { run,store } = fixture();
  expect(store.start(run)).toBe('started');
  expect(store.cancel(run.id)).toBe(true);
  expect(store.checkpoint(run.id,'0',run.progress,'active')).toBe(false);
  expect(store.cancel(run.id)).toBe(false);
  expect(store.read()[0]!.status).toBe('cancelled');
  expect(store.forget(run.id)).toBe(true);
  expect(store.read()).toEqual([]);
});

test('the Hunt cursor survives a fresh store and cancellation keeps its last observed position', () => {
  const { run,port,store } = fixture();
  run.plan.stages[1] = { kind: 'Hunt',position: run.plan.stages[1]!.position,rooms: ['W0N1','E0N1'] };
  expect(store.start(run)).toBe('started');
  expect(store.checkpoint(run.id,'0',{ ...run.progress,phase: '1' },'active')).toBe(true);
  expect(store.checkpoint(run.id,'1',{ ...run.progress,phase: '1' },'active',undefined,{ index: 1,direction: 1 })).toBe(true);
  const reloaded = createMissionRunStore(port);
  expect(reloaded.cancel(run.id)).toBe(true);
  expect(reloaded.read()[0]).toMatchObject({ status: 'cancelled',hunt: { index: 1,direction: 1 } });
});
