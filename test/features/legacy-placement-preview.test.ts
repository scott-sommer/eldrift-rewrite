import { expect, test } from 'vitest';
import { previewLegacyPlacements } from '../../src/features/planning/legacy-placement-preview';

test('retains explicit legacy flags and manual orders while reporting regenerated and ambiguous orders', () => {
  const road = { t: 'road',pos: { x: 0,y: 49,roomName: 'W0N1' },level: 1,priority: -1000,source: 'flag',tag: 'approach' };
  const memory = { W0N1: { road: [road,{ ...road,source: 'roomPlan' },{ ...road,source: 'unknown' }],
    container: [{ t: 'container',pos: { x: 11,y: 22,roomName: 'W0N1' },level: 4,source: 'manual' }] } };
  const before = JSON.stringify(memory);
  const result = previewLegacyPlacements(memory,new Set(['road','container']));
  expect(result).toEqual({
    candidates: [
      { path: 'build.W0N1.road[0]',room: 'W0N1',entry: { type: 'road',x: 0,y: 49,rcl: 1,priority: -1000,source: 'operator',tag: 'approach' } },
      { path: 'build.W0N1.container[0]',room: 'W0N1',entry: { type: 'container',x: 11,y: 22,rcl: 4,priority: 0,source: 'operator' } },
    ],
    regenerate: ['build.W0N1.road[1]'],
    review: [{ path: 'build.W0N1.road[2]',reason: 'unsupported-or-invalid-placement' }],
  });
  expect(JSON.stringify(memory)).toBe(before);
});

test('withholds both copies of a duplicate and rejects invalid room binding', () => {
  const spawn = { t: 'spawn',pos: { x: 12,y: 13,roomName: 'W0N1' },level: 1,source: 'manual' };
  const preview = previewLegacyPlacements({ W0N1: { spawn: [spawn,spawn,{ ...spawn,pos: { ...spawn.pos,roomName: 'W0N2' } }] } },new Set(['spawn']));
  expect(preview.candidates).toEqual([]);
  expect(preview.review.map(item => item.reason)).toEqual(['duplicate-placement','duplicate-placement','unsupported-or-invalid-placement']);
});
