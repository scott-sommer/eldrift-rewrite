import { expect,it } from 'vitest';
import { homeDefenseDefaults } from '../../src/config/home-defense';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { homeDefenderEquipment } from '../../src/features/defense/home-boosts';
import { reconcileRenewableFleet } from '../../src/features/population/renewable-fleet';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';

it('attaches the selected whole-part kit only at higher threat pressure',() => {
  const config = { ...homeDefenseDefaults,homeDefenseBoostTier: 2 as const };
  expect(homeDefenderEquipment('ranged',300,2,config)).toEqual({ body: ['ranged_attack','move'] });
  expect(homeDefenderEquipment('ranged',300,20,config)).toEqual({
    body: ['tough','ranged_attack','move','move'],
    boost: { required: false,timeout: 25,steps: [
      { part: 'ranged_attack',resource: 'KHO2',count: 1 },
      { part: 'move',resource: 'ZHO2',count: 2 },
      { part: 'tough',resource: 'GHO2',count: 1 },
    ] },
  });
});

it('keeps an unchanged queued kit and replaces it when the tier changes',() => {
  const root = {},state = createMemoryPort(() => root),home = 'W0N1';
  const queue = createSpawnQueue(state,home);
  const base = { home,target: home,owner: 'defender',enabled: true,desired: 1,maximum: 1,priority: 7,priorityStep: 0 };
  const first = homeDefenderEquipment('melee',200,20,{ ...homeDefenseDefaults,homeDefenseBoostTier: 1 });
  reconcileRenewableFleet(state,{ ...base,...first },[],[],1);
  const [original] = queue.list();
  reconcileRenewableFleet(state,{ ...base,...first },[],[],2);
  expect(queue.list()[0]?.id).toBe(original?.id);
  const second = homeDefenderEquipment('melee',200,20,{ ...homeDefenseDefaults,homeDefenseBoostTier: 3 });
  reconcileRenewableFleet(state,{ ...base,...second },[],[],3);
  expect(queue.list()).toHaveLength(1);
  expect(queue.list()[0]?.id).not.toBe(original?.id);
  expect(queue.list()[0]?.boost?.steps[0]?.resource).toBe('XUH2O');
});
