import { createNativeBuildFlags } from './native-build-flags';
import { framedIdentity } from '../core/framed-identity';
import { createLegacyPlacementStage } from '../features/planning/legacy-placement-stage';
import { createMemoryPort } from '../adapters/screeps/memory';
import { nativePlanningLimits } from '../adapters/screeps/planning-limits';
import { observeRoomPlanningInput } from '../adapters/screeps/room-assessment';
import { previewLegacyRoomDraft } from '../features/planning/legacy-room-draft';
import { planSchema } from '../features/planning/plan-state';
import { peekState } from '../persistence/versioned-state';
import { stateKey } from '../persistence/state-key';

export function createNativeConstructionOperator() {
  const state = createMemoryPort(() => Memory);
  function inspect(room: string) {
    if (!Game.rooms[room]?.controller?.my) return undefined;
    const observation = observeRoomPlanningInput(room);
    if (!observation) return undefined;
    const limits = nativePlanningLimits(), types = Object.keys(limits), schema = planSchema(room,types);
    const plan = peekState(state,stateKey('planning',room),schema) ?? schema.initial();
    const build = (Memory as Memory & { build?: unknown }).build;
    const result = previewLegacyRoomDraft({ build,plan,observation,limits,
      blocksMovement: type => (OBSTACLE_OBJECT_TYPES as readonly string[]).includes(type) });
    const intent = result.status === 'assessed' ? framedIdentity([room,String(plan.revision),JSON.stringify(result.preview.candidates)]) : undefined;
    return { plan,types,result,intent };
  }
  return {
    processBuildFlags: createNativeBuildFlags(state),
    previewLegacy(room: string) {
      const view = inspect(room);
      return view ? { room,tick: Game.time,...view.result,intent: view.intent } : { status: 'unavailable' as const };
    },
    stageLegacy(room: string, expectedRevision: number, intent: string) {
      const view = inspect(room);
      if (!view) return { status: 'unavailable' as const };
      if (view.plan.revision !== expectedRevision) return { status: 'stale' as const,planRevision: view.plan.revision };
      const { result } = view;
      if (result.status !== 'assessed' || !result.validation.ok) return { status: 'refused' as const,result };
      if (view.intent !== intent) return { status: 'changed' as const };
      const entries = result.preview.candidates.map(candidate => candidate.entry);
      const stage = createLegacyPlacementStage(state,room,view.types);
      const pending = stage.pending(view.plan);
      if (pending.length && JSON.stringify(pending) !== JSON.stringify(entries)) return { status: 'pending' as const };
      const changed = stage.stage(view.plan,entries);
      return { status: 'staged' as const,changed,planRevision: view.plan.revision,entries: entries.length };
    },
  };
}
