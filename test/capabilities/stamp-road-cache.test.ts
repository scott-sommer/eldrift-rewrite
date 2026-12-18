import { createDraftRouteCache,prepareDraftRouteStep } from '../../src/capabilities/planning/draft-route-cache';
import { expect,test,vi } from 'vitest';
import { createDraftRoadCache,prepareDraftRoadStep } from '../../src/capabilities/planning/draft-road-cache';
import { finishDraftBatch } from '../../src/capabilities/planning/finish-draft-batch';
import type { FinishDraftInput } from '../../src/capabilities/planning/finish-draft';
import { planningObservation } from '../fixtures/planning-observation';
import { planningLimits } from '../fixtures/planning-limits';

test('sliced road work reuses preparation and accepts the same checkpoint after a cold reset',() => {
  const input: FinishDraftInput = {
    observation: planningObservation(),limits: planningLimits,storage: { x: 25,y: 25 },
    anchors: [{ x: 27,y: 25 }],entries: [{ type: 'storage',position: { x: 25,y: 25 },rcl: 4 }],
    blocksMovement: type => type === 'storage',search: () => () => ({ incomplete: false,cost: 1,path: [{ x: 26,y: 25 }] }),
  };
  const prepare = vi.fn(prepareDraftRoadStep);
  const cache = createDraftRoadCache(prepare);
  const first = finishDraftBatch(input,'binding',undefined,0,() => true,cache);
  expect(first.ok).toBe(true);
  if (!first.ok) throw new Error('Preparation failed');
  const checkpoint = JSON.parse(JSON.stringify(first.checkpoint));
  const warm = finishDraftBatch(input,'binding',checkpoint,0,() => true,cache);
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(warm).toEqual(finishDraftBatch(input,'binding',checkpoint,0,() => true,createDraftRoadCache()));
  finishDraftBatch(input,'changed-policy',undefined,0,() => true,cache);
  expect(prepare).toHaveBeenCalledTimes(2);
});

test('score preparation is reused only while the weighted destinations stay unchanged',() => {
  const input = {
    observation: planningObservation(),limits: planningLimits,storage: { x: 25,y: 25 },
    entries: [{ type: 'storage',position: { x: 25,y: 25 },rcl: 4 }],
    blocksMovement: (type: string) => type === 'storage',
    search: () => () => ({ incomplete: false,cost: 1,path: [{ x: 26,y: 25 }] }),
    serviceWeights: {},hauling: [{ id: 'source',position: { x: 27,y: 25 },weight: 1 }],
  };
  const prepare = vi.fn(prepareDraftRouteStep);
  const cache = createDraftRouteCache(prepare);
  const first = cache(input,'binding');
  expect(cache(input,'binding').revision).toBe(first.revision);
  expect(prepare).toHaveBeenCalledTimes(1);
  const changed = { ...input,hauling: [{ ...input.hauling[0]!,weight: 2 }] };
  expect(cache(changed,'binding').revision).not.toBe(first.revision);
  expect(prepare).toHaveBeenCalledTimes(2);
});
