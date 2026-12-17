import { expect,it } from 'vitest';
import { planTowerActions } from '../../src/capabilities/defense/tower-policy';

const tower = (id: string,energy = 600) => ({ id,energy,x: 10,y: 10 });
const target = (id: string,hits: number,goal: number,priority = 0) => ({ id,x: 11,y: 11,hits,goal,priority });
const policy = { energyCost: 10,reserve: 500,repairFunded: true,amount: () => 100 };

it('defends with funded towers and defers healing and repairs while hostiles remain',() => {
  expect(planTowerActions([tower('dry',9),tower('funded',10)],[target('intruder',200,0)],
    [target('ally',50,100)],[target('road',10,500)],policy))
    .toEqual([{ tower: 'funded',target: 'intruder',kind: 'attack' }]);
});

it('allocates only the needed healing before spending maintenance energy',() => {
  const towers = [tower('a',20),tower('b',500),tower('c',501)];
  expect(planTowerActions(towers,[],[target('ally',50,100)],[target('road',10,500)],policy))
    .toEqual([{ tower: 'a',target: 'ally',kind: 'heal' },{ tower: 'c',target: 'road',kind: 'repair' }]);
  expect(planTowerActions(towers,[],[],[target('road',10,500)],{ ...policy,repairFunded: false }))
    .toEqual([]);
});

it('limits combat recovery to its configured number of towers and leaves allies out of that priority',() => {
  const towers = [tower('a'),tower('b')];
  const hostiles = [target('enemy',400,0)];
  const injured = [target('ally',20,300),{ ...target('retreating',50,500),recovery: true as const }];
  expect(planTowerActions(towers,hostiles,injured,[],{ ...policy,combatHealLimit: 1 })).toEqual([
    { tower: 'a',target: 'retreating',kind: 'heal' },{ tower: 'b',target: 'enemy',kind: 'attack' },
  ]);
  expect(planTowerActions(towers,hostiles,injured,[],{ ...policy,combatHealLimit: 0 }).every(intent => intent.kind === 'attack')).toBe(true);
});
