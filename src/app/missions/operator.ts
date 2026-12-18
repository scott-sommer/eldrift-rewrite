import { createEscortOperator } from './escort-operator';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { compileMissionMarkers } from '../../features/missions/marker-plan';
import { createMissionPlanStore } from '../../features/missions/plan-store';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import { missionUnitOwner } from '../../features/missions/run-model';
import type { MissionRun } from '../../features/missions/run-model';
import { createMissionRunStore } from '../../features/missions/run-store';
import { prepareMissionRun } from './launch';
import type { MissionSpawnOptions } from './launch';
import type { StatePort } from '../../persistence/versioned-state';

export function createMissionOperator(state: StatePort) {
  const plans = createMissionPlanStore(state), runs = createMissionRunStore(state);
  return {
    inspectPlans: plans.read,
    spawnTnT: createEscortOperator(state),
    inspectRuns: runs.read,
    cancelMission: runs.cancel,
    forgetMission(id: string) {
      const run = runs.read().find(item => item.id === id);
      return !!run && run.status !== 'active' && released(state,run) && runs.forget(id);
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

function released(state: StatePort,run: MissionRun): boolean {
  const owners = new Set(run.roster.map((_member,index) => missionUnitOwner(run.id,index)));
  if (Object.values(Game.creeps).some(unit => owners.has(unit.memory.population?.owner ?? ''))) return false;
  const homes = new Set(run.roster.map(member => member.home));
  return [...homes].every(home => !createSpawnQueue(state,home).list().some(item => owners.has(item.owner)));
}
