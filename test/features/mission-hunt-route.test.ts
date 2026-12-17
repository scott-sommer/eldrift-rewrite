import { expect,test } from 'vitest';
import { advanceHuntRoute } from '../../src/features/missions/hunt-route';
import type { HuntCursor } from '../../src/features/missions/hunt-route';

test('the Hunt cursor reverses only at either end and leaves a single-room patrol stationary', () => {
  let cursor: HuntCursor = { index: 0,direction: 1 };
  const observed = [cursor.index];
  for (let step = 0; step < 7; step++) {
    cursor = advanceHuntRoute(cursor,4)!;
    observed.push(cursor.index);
  }
  expect(observed).toEqual([0,1,2,3,2,1,0,1]);
  expect(advanceHuntRoute({ index: 0,direction: 1 },1)).toBeUndefined();
});
