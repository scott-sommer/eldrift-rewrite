import { afterEach,expect,test,vi } from 'vitest';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createCreepMaintenance } from '../../src/app/creep-maintenance';
import { createNativeCreepRecordRetirement } from '../../src/app/native-creep-record-retirement';

afterEach(() => vi.unstubAllGlobals());

test('death removes the settled task envelope and generated creep Memory while retaining live and external records',() => {
  const generated = 'ed-W0N1-1', shared = 'ed-W0N1-2', reused = 'ed-W0N1-3';
  const population = { owner: 'work',home: 'W0N1' };
  const memory = { eldrift: undefined as unknown,creeps: {
    [generated]: { population },[shared]: { population,userSetting: true },[reused]: { population },
  } };
  const game = { creeps: {} };
  vi.stubGlobal('Memory',memory);
  vi.stubGlobal('Game',game);
  let roster = [generated,shared,reused].map(name => ({ name,id: name + '-old' }));
  const port = createMemoryPort(() => memory);
  const maintain = createCreepMaintenance(port,() => roster,{},undefined,undefined,createNativeCreepRecordRetirement(port));
  maintain();
  for (const { name } of roster) port.write('tasks/' + name,{ owner: 'tasks',version: 2,data: { unit: name,queue: [] } });
  roster = [{ name: reused,id: reused + '-replacement' }];
  game.creeps = { [reused]: {} };
  expect(maintain()).toBe(true);
  expect(port.read('tasks/' + generated)).toBeUndefined();
  expect(port.read('tasks/' + shared)).toBeUndefined();
  expect(port.read('tasks/' + reused)).toMatchObject({ data: { queue: [] } });
  expect(memory.creeps).toEqual({ [shared]: { population,userSetting: true },[reused]: { population } });
});
