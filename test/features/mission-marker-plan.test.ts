import { expect,test } from 'vitest';
import { compileMissionMarkers } from '../../src/features/missions/marker-plan';
import { createMissionPlanStore } from '../../src/features/missions/plan-store';
import { createMemoryPort } from '../../src/adapters/screeps/memory';

const position = { room: 'W0N1',x: 12,y: 14 };
const marker = (tail: string,room = position.room) => ({ name: 'Miss:siege:' + tail,position: { ...position,room } });

test('mission markers retain ordered stage types, target positions and options', () => {
  const result = compileMissionMarkers('siege',[
    marker('3:Hunt:W0N1,E0N1:all'),marker('1:Tar:gate'),marker('0:Rally'),
    marker('2:Train:dh'),marker('1:Form:dh:3:fpos'),marker('4:Sign'),
    marker('5:Claim'),marker('6:Portal'),{ name: 'Miss:siege2:0:bad',position },
  ]);
  expect(result).toEqual({ status: 'ready',plan: { id: 'siege',stages: [
    { kind: 'Rally',position },
    { kind: 'Form',position,formation: 'dh',direction: 3,lockPosition: true,targets: [position] },
    { kind: 'Train',position,formation: 'dh',targets: [] },
    { kind: 'Hunt',position,rooms: ['W0N1','E0N1'],structures: 'all' },
    { kind: 'Sign',position },{ kind: 'Claim',position },{ kind: 'Portal',position },
  ] } });
});

test('duplicate, sparse, malformed and out-of-room target markers are refused', () => {
  expect(compileMissionMarkers('siege',[marker('0:Rally'),marker('0:Claim')])).toMatchObject({ status: 'invalid',reason: 'duplicate-stage' });
  expect(compileMissionMarkers('siege',[marker('0:Rally'),marker('2:Claim')])).toMatchObject({ status: 'invalid',reason: 'missing-stage',stage: 1 });
  expect(compileMissionMarkers('siege',[marker('0:Form:dh:2')])).toMatchObject({ status: 'invalid',reason: 'marker' });
  expect(compileMissionMarkers('siege',[marker('0:Hunt:W0N1,')])).toMatchObject({ status: 'invalid',reason: 'marker' });
  expect(compileMissionMarkers('siege',[marker('0:Train:dh'),marker('0:Tar1','E0N1')])).toMatchObject({ status: 'invalid',reason: 'targets' });
  expect(compileMissionMarkers('siege',[marker('0:Rally'),marker('0:Tar1')])).toMatchObject({ status: 'invalid',reason: 'targets' });
});

test('plan saves are idempotent, replace by id, and survive a fresh store', () => {
  const memory = {};
  const port = createMemoryPort(() => memory), store = createMissionPlanStore(port);
  const result = compileMissionMarkers('siege',[marker('0:Rally')]);
  if (result.status !== 'ready') throw new Error('Expected a valid plan');
  expect(store.save(result.plan)).toBe('saved');
  const materialized = createMissionPlanStore(port);
  expect(materialized.save(result.plan)).toBe('existing');
  expect(materialized.save({ ...result.plan,stages: [] })).toBe('invalid');
  expect(materialized.read()).toEqual([result.plan]);
  const replacement = { ...result.plan,stages: [{ kind: 'Claim',position }] } as const;
  expect(materialized.save({ ...replacement,stages: [...replacement.stages] })).toBe('saved');
  expect(store.read()).toEqual([replacement]);
});
