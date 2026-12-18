import { expect,test } from 'vitest';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createMissionBoostGate } from '../../src/app/missions/boost-gate';
import { createBoostRequests } from '../../src/features/industry/boosts/store';
import { missionArmoredEquipment } from '../../src/features/missions/boost-policy';
import type { BoostRequest } from '../../src/capabilities/industry/boosts/model';

test('mission equipment uses the selected tier for the parts that actually spawn', () => {
  const equipment = missionArmoredEquipment('D',['work','move'],['work','move'],160,{ tier: 2,required: true,timeout: 25 });
  expect(equipment).toEqual({ body: ['tough','work','move'],boost: { required: true,timeout: 25,steps: [
    { part: 'tough',resource: 'GHO2',count: 1 },
    { part: 'work',resource: 'ZH2O',count: 1 },
    { part: 'move',resource: 'ZHO2',count: 1 },
  ] } });
  expect(missionArmoredEquipment('C',['claim','move'],['claim','move'],650,{ tier: 3,required: true,timeout: 25 }))
    .toEqual({ body: ['claim','move'] });
});

test('mission boost cleanup waits for settlement and acknowledges a failed required request on retirement', () => {
  const port = createMemoryPort(() => memory), memory = {};
  const store = createBoostRequests(port), gate = createMissionBoostGate(port);
  const owner = 'mission-run:run:0';
  const unit = { id: 'unit',memory: {} } as unknown as Creep;
  const request: BoostRequest = { id: 'birth',owner,unit: unit.id,name: 'unit',home: 'W0N1',
    steps: [{ part: 'move',resource: 'ZO',count: 1 }],expiresAt: 80,required: true };
  const units = new Map([[owner,unit]]);
  expect(store.submit(request,1)).toBe(true);
  expect(gate(units).waiting(unit)).toBe(true);
  gate(units).settle(new Set([owner]));
  expect(store.get(owner,'birth')?.cancelRequested).toBe(false);
  gate(units).settle(new Set());
  expect(store.get(owner,'birth')?.cancelRequested).toBe(true);
  store.update(owner,'birth',job => { job.status = 'cancelled'; });
  expect(gate(units).failed(unit)).toBe(true);
  gate(units).settle(new Set());
  expect(store.get(owner,'birth')?.acknowledged).toBe(true);
  expect(gate(units).waiting(unit)).toBe(false);
});
