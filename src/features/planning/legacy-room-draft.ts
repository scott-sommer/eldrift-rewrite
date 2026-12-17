import { assessRoom } from '../../capabilities/planning/assessment';
import type { AssessmentInput } from '../../capabilities/planning/assessment-model';
import type { StructureLimits } from '../../capabilities/planning/core-model';
import { validateDraft } from '../../capabilities/planning/draft-validation';
import { placementFailures } from '../../capabilities/planning/placement-validation';
import { placementKey } from './dependencies';
import { previewLegacyPlacements } from './legacy-placement-preview';
import type { PlanState } from './plan-model';
import { mergeOperatorPlacements } from './operator-placements';

interface LegacyRoomPreviewInput {
  build: unknown;
  plan: PlanState;
  observation: AssessmentInput;
  limits: StructureLimits;
  blocksMovement(type: string): boolean;
}

/** Run the ordinary draft checks with the imported placements and return the failures for review. */
export function previewLegacyRoomDraft(input: LegacyRoomPreviewInput) {
  const { plan,observation,limits,blocksMovement } = input;
  const preview = previewLegacyPlacements(roomBuild(input.build,plan.room),new Set(Object.keys(limits)));
  const priorOperators = new Set(plan.entries.filter(entry => entry.source === 'operator').map(placementKey));
  const collisions = preview.candidates.filter(({ entry }) => priorOperators.has(placementKey(entry)));
  if (preview.review.length || collisions.length) return { status: 'review' as const,preview,collisions };
  if (!preview.candidates.length) return { status: 'empty' as const,preview };
  const draft = plan.entries.map(({ x,y,...metadata }) => ({ ...metadata,position: { x,y } }));
  const entries = mergeOperatorPlacements(draft,preview.candidates.map(candidate => candidate.entry));
  const validation = validateDraft({ assessment: assessRoom(observation),entries,limits,blocksMovement,
    constraints: observation.constraints,placementFailures: placements => placementFailures(placements,observation) });
  return { status: 'assessed' as const,preview,validation,planRevision: plan.revision };
}

function roomBuild(build: unknown, room: string): unknown {
  if (!build || typeof build !== 'object' || Array.isArray(build)) return build;
  return Object.hasOwn(build,room) ? { [room]: (build as Record<string,unknown>)[room] } : undefined;
}
