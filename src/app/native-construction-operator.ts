import { createMemoryPort } from '../adapters/screeps/memory';
import { nativePlanningLimits } from '../adapters/screeps/planning-limits';
import { observeRoomPlanningInput } from '../adapters/screeps/room-assessment';
import { previewLegacyRoomDraft } from '../features/planning/legacy-room-draft';
import { planSchema } from '../features/planning/plan-state';
import { peekState } from '../persistence/versioned-state';
import { stateKey } from '../persistence/state-key';

export function createNativeConstructionOperator() {
  const state = createMemoryPort(() => Memory);
  return {
    previewLegacy(room: string) {
      if (!Game.rooms[room]?.controller?.my) return { status: 'unavailable' as const };
      const observation = observeRoomPlanningInput(room);
      if (!observation) return { status: 'unavailable' as const };
      const limits = nativePlanningLimits(), schema = planSchema(room,Object.keys(limits));
      const plan = peekState(state,stateKey('planning',room),schema) ?? schema.initial();
      const build = (Memory as Memory & { build?: unknown }).build;
      return { room,tick: Game.time,...previewLegacyRoomDraft({ build,plan,observation,limits,
        blocksMovement: type => (OBSTACLE_OBJECT_TYPES as readonly string[]).includes(type) }) };
    },
  };
}
