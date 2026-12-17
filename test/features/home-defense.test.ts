import { expect,it } from 'vitest';
import { homeDefenderBody,homeDefenderDemand } from '../../src/features/defense/home-response';

it('uses the marker count as a standing floor while escalating combat by observed pressure',() => {
  expect(homeDefenderDemand(0,3,9,400)).toEqual({ melee: 3,ranged: 0 });
  expect(homeDefenderDemand(20,0,3,400)).toEqual({ melee: 1,ranged: 2 });
  expect(homeDefenderDemand(40,0,9,400)).toEqual({ melee: 3,ranged: 6 });
});

it('uses melee when the sponsor cannot afford even the smallest mobile ranged body',() => {
  expect(homeDefenderDemand(40,0,3,199)).toEqual({ melee: 3,ranged: 0 });
  expect(homeDefenderBody('ranged',199)).toEqual([]);
  expect(homeDefenderBody('melee',199)).toEqual(['attack','move']);
});
