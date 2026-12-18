import { createLegacyMissionCutover } from './legacy-cutover';
import { createLegacyRunImport } from './legacy-run';
import { convertLegacyMissionPlan } from '../../features/missions/legacy-plan';
import { createMissionScheduleOperator } from './schedule-operator';
import { createEscortOperator } from './escort-operator';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { compileMissionMarkers } from '../../features/missions/marker-plan';
import { createMissionPlanStore } from '../../features/missions/plan-store';
import { missionReleased } from './release';
import { createMissionRunStore } from '../../features/missions/run-store';
import { prepareMissionRun } from './launch';
import type { MissionSpawnOptions } from './launch';
import type { StatePort } from '../../persistence/versioned-state';

export function createMissionOperator(state: StatePort) {
  const plans = createMissionPlanStore(state), runs = createMissionRunStore(state);
  return {
    ...createMissionScheduleOperator(state),
    ...createLegacyRunImport(state),
    ...createLegacyMissionCutover(state),
    inspectPlans: plans.read,
    previewLegacyPlan: convertLegacyMissionPlan,
    importLegacyPlan(id: string,value: unknown) {
      const result = convertLegacyMissionPlan(id,value);
      if (result.status !== 'ready') return result;
      return { status: plans.save(result.plan,false),plan: result.plan };
    },
    spawnTnT: createEscortOperator(state),
    inspectRuns: runs.read,
    cancelMission: runs.cancel,
    forgetMission(id: string) {
      const run = runs.read().find(item => item.id === id);
      return !!run && run.status !== 'active' && missionReleased(state,run) && runs.forget(id);
    },
    spawnMission(planId: string,id: string,options: MissionSpawnOptions) {
      const plan = plans.read().find(item => item.id === planId);
      if (!plan) return 'unknown-plan';
      const launch = prepareMissionRun(plan,id,options);
      return launch.status === 'ready' ? runs.start(launch.run) : launch.status;
    },
    createMissionPlan(id: string) {
      const markers = Object.values(Game.flags).map(flag => ({ name: flag.name,position: movementPosition(flag.pos) }));
      const compiled = compileMissionMarkers(id,markers);
      return compiled.status === 'ready' ? { status: plans.save(compiled.plan),plan: compiled.plan } : compiled;
    },
  };
}
