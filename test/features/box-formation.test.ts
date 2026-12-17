import { expect,test } from 'vitest';
import { assignBoxSlots,boxSlots } from '../../src/features/defense/box-formation';

const anchor = { room: 'W0N1',x: 20,y: 20 };

test('box rotation preserves slot order and refuses a footprint on the room exit', () => {
  const slots = boxSlots(anchor,{ width: 2,rotation: 1,roles: ['A','H'] });
  expect(slots.slice(0,3)).toEqual([
    { index: 0,position: anchor,role: 'A' },
    { index: 1,position: { ...anchor,y: 21 },role: 'H' },
    { index: 2,position: { ...anchor,x: 19 } },
  ]);
  expect(boxSlots({ ...anchor,x: 2 },{ width: 2,rotation: 1 })).toEqual([]);
});

test('slot assignment repairs stale role bindings and preserves surviving slots for a replacement', () => {
  const slots = boxSlots(anchor,{ width: 2,rotation: 0,roles: ['A','H'] });
  const attacker = { name: 'a',role: 'A',slot: 1 } as const;
  const healer = { name: 'h',role: 'H',slot: 1 } as const;
  const first = assignBoxSlots([attacker,healer],slots);
  expect(first.get('a')?.index).toBe(0);
  expect(first.get('h')?.index).toBe(1);
  const replacement = assignBoxSlots([{ ...healer,slot: first.get('h')!.index },{ name: 'new',role: 'A' }],slots);
  expect(replacement.get('h')?.index).toBe(1);
  expect(replacement.get('new')?.index).toBe(0);
});
