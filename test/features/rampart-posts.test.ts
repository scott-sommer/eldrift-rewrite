import { expect,it } from 'vitest';
import { assignRampartPosts } from '../../src/features/defense/rampart-posts';

it('assigns distinct posts by weapon reach and leaves occupied tiles alone',() => {
  const defenders = [{ id: 'melee',x: 22,y: 20,range: 1 as const },{ id: 'ranged',x: 22,y: 20,range: 3 as const }];
  const posts = [{ id: 'front',x: 23,y: 20,hits: 400 },{ id: 'rear',x: 22,y: 20,hits: 400 },
    { id: 'occupied',x: 23,y: 21,hits: 1000,occupant: 'ally' }];
  expect(assignRampartPosts(defenders,posts,[{ x: 24,y: 20 }])).toEqual(new Map([['melee','front'],['ranged','rear']]));
});

it('keeps a valid occupied post and reassigns a flexible defender to fit a constrained one',() => {
  const defenders = [{ id: 'held',x: 21,y: 21,range: 3 as const },{ id: 'flex',x: 23,y: 20,range: 3 as const },
    { id: 'limited',x: 23,y: 21,range: 1 as const }];
  const posts = [{ id: 'near',x: 23,y: 21,hits: 500 },{ id: 'far',x: 22,y: 20,hits: 300 },
    { id: 'held-post',x: 21,y: 21,hits: 700,occupant: 'held' }];
  const placements = assignRampartPosts(defenders,posts,[{ x: 24,y: 20 }]);
  expect(placements).toEqual(new Map([['held','held-post'],['limited','near'],['flex','far']]));
});
