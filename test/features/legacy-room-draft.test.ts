import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createLegacyPlacementStage } from '../../src/features/planning/legacy-placement-stage';
import { expect, test } from 'vitest';
import { previewLegacyRoomDraft } from '../../src/features/planning/legacy-room-draft';
import { planningLimits } from '../fixtures/planning-limits';
import type { AssessmentInput } from '../../src/capabilities/planning/assessment-model';
import type { PlanState } from '../../src/features/planning/plan-model';

function fixture() {
  const plan: PlanState = { room: 'W0N1',revision: 8,strategy: null,entries: [] };
  const build = { W0N1: { road: [{ t: 'road',source: 'flag',level: 1,pos: { x: 23,y: 25,roomName: 'W0N1' } }] } };
  const terrain = Array<'plain' | 'wall'>(2500).fill('plain');
  const observation: AssessmentInput = { terrain,objects: [],infrastructure: [],constraints: [] };
  return { build,plan,observation,limits: planningLimits,blocksMovement: (type: string) => type !== 'road' };
}

test('checks legacy roads against the observed room without editing the committed plan', () => {
  const input = fixture();
  expect(previewLegacyRoomDraft(input)).toMatchObject({ status: 'assessed',planRevision: 8,validation: { ok: true } });
  input.observation.objects = [{ id: 'source',kind: 'source',position: { x: 23,y: 25 } }];
  expect(previewLegacyRoomDraft(input)).toMatchObject({ status: 'assessed',validation: { ok: false,phase: 'placement' } });
  expect(input.plan.entries).toEqual([]);
});

test('leaves existing operator entries under current operator ownership', () => {
  const input = fixture();
  input.plan.entries.push({ type: 'road',x: 23,y: 25,rcl: 2,priority: 42,source: 'operator' });
  expect(previewLegacyRoomDraft(input)).toMatchObject({ status: 'review',collisions: [{ room: 'W0N1' }] });
  expect(input.plan.entries[0]?.priority).toEqual(42);
});

test('staged placements affect only planning input for the exact base revision', () => {
  const input = fixture(), state = createMemoryPort(() => memory);
  const memory = {}, stage = createLegacyPlacementStage(state,'W0N1',Object.keys(input.limits));
  const preview = previewLegacyRoomDraft(input);
  if (preview.status !== 'assessed' || !preview.validation.ok) throw new Error('Expected a valid preview');
  const entries = preview.preview.candidates.map(item => item.entry);
  expect(stage.stage(input.plan,entries)).toBe(true);
  expect(stage.stage(input.plan,entries)).toBe(false);
  expect(input.plan.entries).toEqual([]);
  expect(state.read('planning/W0N1')).toBeUndefined();
  expect(stage.read(input.plan).entries).toEqual(entries);
  const newer = { ...input.plan,revision: 9 };
  expect(stage.read(newer)).toEqual(newer);
});
