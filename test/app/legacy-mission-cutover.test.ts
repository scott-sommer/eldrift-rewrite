import { afterEach,expect,it,vi } from 'vitest';
import { createMissionOperator } from '../../src/app/missions/operator';
import { createMemoryPort } from '../../src/adapters/screeps/memory';

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const home = 'W0N1', pos = { roomName: home,x: 20,y: 20 };
  vi.stubGlobal('Game',{ time: 10,rooms: { [home]: { controller: { my: true },energyCapacityAvailable: 300 } },creeps: {} });
  const memory = { eldrift: undefined as unknown,unrelated: { preserved: true } };
  const port = createMemoryPort(() => memory);
  const missions = createMissionOperator(port);
  const manifest = {
    id: 'import-route',source: 'a'.repeat(40),memorySha256: 'b'.repeat(64),
    plan: { id: 'route',record: { type: 0,stages: [
      { type: 0,options: { pos,range: 2 },passCriteria: { type: 0,options: { pos,range: 4 } } },
    ] } },
    runs: [],
    schedules: [{ id: 'wave',record: { missionPlan: 'route',targetTime: 20,recurring: 5,wave: 3,options: { rooms: [home] } } }],
  };
  return { missions,memory,port,manifest };
}

it('publishes the linked records and receipt together and refuses a changed retry',() => {
  const { missions,memory,port,manifest } = fixture();
  const invalid = { ...manifest,schedules: [...manifest.schedules,{ id: 'invalid',record: { ...manifest.schedules[0]!.record,missionPlan: 'wrong' } }] };
  expect(missions.importLegacyCutover(invalid)).toMatchObject({ status: 'review',id: 'invalid',reason: 'plan-reference' });
  expect(memory.eldrift).toBeUndefined();
  expect(missions.previewLegacyCutover(manifest).status).toBe('ready');
  expect(memory.eldrift).toBeUndefined();
  expect(missions.importLegacyCutover(manifest)).toEqual({ status: 'imported' });
  const stored = JSON.stringify(memory);
  const reloaded = createMissionOperator(port);
  expect(reloaded.importLegacyCutover(manifest)).toEqual({ status: 'existing' });
  expect(reloaded.importLegacyCutover({ ...manifest,memorySha256: 'c'.repeat(64) })).toEqual({ status: 'manifest-conflict' });
  expect(JSON.stringify(memory)).toBe(stored);
  expect(reloaded.inspectPlans()[0]?.id).toBe('route');
  expect(reloaded.inspectMissionSchedules()[0]).toMatchObject({ id: 'wave',wave: 3,nextAt: 20 });
  expect(memory.unrelated).toEqual({ preserved: true });
});

it('rejects a one-shot schedule whose run ID is reserved by an imported recurring schedule',() => {
  const { missions,memory,manifest } = fixture();
  const collision = { id: 'wave_4',record: { ...manifest.schedules[0]!.record,recurring: -1,wave: 0 } };
  expect(missions.importLegacyCutover({ ...manifest,schedules: [...manifest.schedules,collision] }))
    .toMatchObject({ status: 'review',kind: 'schedule',reason: 'schedule-id-conflict:wave_4' });
  expect(memory.eldrift).toBeUndefined();
});

it('leaves the root untouched if any staged envelope cannot be published',() => {
  const { port,memory } = fixture();
  const value = { owner: 'tests',version: 1,data: true };
  port.write('tests/existing',value);
  const root = memory.eldrift;
  expect(() => port.writeBatch?.(new Map([['tests/staged',value],['invalid-key',value]]))).toThrow('Invalid state key');
  expect(memory.eldrift).toBe(root);
  expect(port.read('tests/staged')).toBeUndefined();
});
