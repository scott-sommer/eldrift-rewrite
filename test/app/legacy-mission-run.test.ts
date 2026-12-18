import { afterEach,expect,it,vi } from 'vitest';
import { createLegacyRunImport } from '../../src/app/missions/legacy-run';
import { adoptLegacyMissionUnits } from '../../src/app/missions/legacy-roster';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createMissionRunStore } from '../../src/features/missions/run-store';

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const home = 'W1N1', pos = { roomName: home,x: 20,y: 20 };
  const plan = { type: 1,formations: [{ id: 'dh',direction: 1 }],stages: [
    { type: 1,options: { pos,formationIndex: 0 },passCriteria: { type: 2,options: { pos } } },
  ] };
  const units = { demolition: creep('demolition','D',home),healer: creep('healer','H',home) };
  vi.stubGlobal('Game',{ time: 10,rooms: { [home]: { controller: { my: true },energyCapacityAvailable: 300 } },creeps: units });
  const memory = {}, port = createMemoryPort(() => memory);
  const record = { id: 'squad',missionPlanId: 'route',state: 1,type: 1,stageIndex: 0,spawnRooms: [home],creepIds: Object.keys(units) };
  const operator = createLegacyRunImport(port);
  expect(operator.importLegacyRun('squad',record,plan,{}).status).toBe('started');
  const runs = createMissionRunStore(port);
  return { units,runs,run: runs.read()[0]! };
}

function creep(name: string,role: string,homeRoom: string) {
  return { id: name + '-id',name,my: true,spawning: false,memory: { missionId: 'squad',role,homeRoom } as CreepMemory };
}

it('fails an imported run before claiming any slot if a legacy creep has been replaced',() => {
  const { units,runs,run } = fixture();
  units.healer.id = 'replacement-id';
  expect(adoptLegacyMissionUnits(run,new Map())).toBe(false);
  expect(units.demolition.memory.population).toBeUndefined();
  expect(runs.settleLegacyAdoption(run.id,false)).toBe(true);
  expect(runs.read()[0]).toMatchObject({ status: 'failed',failure: 'legacy-roster-changed' });
  expect(runs.read()[0]?.legacyPending).toBeUndefined();
});

it('accepts an identical already-owned slot when replaying adoption after an interrupted tick',() => {
  const { units,runs,run } = fixture();
  units.demolition.memory.population = { owner: 'mission-run:squad:0',home: 'W1N1' };
  const owned = new Map([['mission-run:squad:0',units.demolition as unknown as Creep]]);
  expect(adoptLegacyMissionUnits(run,owned)).toBe(true);
  expect(units.healer.memory.population).toEqual({ owner: 'mission-run:squad:1',home: 'W1N1' });
  expect(runs.settleLegacyAdoption(run.id,true)).toBe(true);
  expect(runs.read()[0]?.legacyPending).toBeUndefined();
});
