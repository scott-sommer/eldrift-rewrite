import { expect,it } from 'vitest';
import { invaderPressure,responseDemand } from '../../src/features/defense/remote-response';
import { bodyCost } from '../../src/capabilities/spawning/body';

it('scales hunters by pressure, respects capacity and preserves ranged attack when healing',() => {
  const pressure = invaderPressure([{ attack: 8,ranged: 4,heal: 3,work: 2,claim: 0 }]);
  expect(pressure).toBe(23);
  const funded = responseDemand('invader',pressure,true,2,700);
  expect(funded.desired).toBe(2);
  expect(funded.body).toEqual(['ranged_attack','move','ranged_attack','move','heal','move']);
  expect(bodyCost(funded.body)).toBe(700);
  expect(responseDemand('invader',2,false,1,199).body).toEqual([]);
});

it('allocates melee core clearers separately and does not recruit against player or Keeper contact',() => {
  expect(responseDemand('core',0,false,3,390)).toEqual({ desired: 1,body: ['attack','move','attack','move','attack','move'] });
  for (const kind of ['player','keeper'] as const) expect(responseDemand(kind,100,true,3,3000))
    .toEqual({ desired: 0,body: [] });
});
