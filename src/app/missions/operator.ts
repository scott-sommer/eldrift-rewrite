import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { compileMissionMarkers } from '../../features/missions/marker-plan';
import { createMissionPlanStore } from '../../features/missions/plan-store';
import type { StatePort } from '../../persistence/versioned-state';

export function createMissionOperator(state: StatePort) {
  const plans = createMissionPlanStore(state);
  return {
    inspectPlans: plans.read,
    createMissionPlan(id: string) {
      const markers = Object.values(Game.flags).map(flag => ({ name: flag.name,position: movementPosition(flag.pos) }));
      const compiled = compileMissionMarkers(id,markers);
      return compiled.status === 'ready' ? { status: plans.save(compiled.plan),plan: compiled.plan } : compiled;
    },
  };
}
