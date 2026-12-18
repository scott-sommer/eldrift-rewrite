import { missionArmoredEquipment } from '../../features/missions/boost-policy';
import type { MissionBoostPolicy } from '../../features/missions/boost-policy';
import { observePopulation } from '../../adapters/screeps/population';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { MissionRole } from '../../features/missions/formations';
import { missionPrefix,missionUnitOwner } from '../../features/missions/run-model';
import type { MissionRun } from '../../features/missions/run-model';
import type { StatePort } from '../../persistence/versioned-state';

const recipe: Record<MissionRole,BodyPart[]> = { S: ['move'],T: ['attack','ranged_attack','move','move'],L: ['heal','ranged_attack','move','move'],K: ['ranged_attack','heal','move','move'],C: ['claim','move'],D: ['work','move'],M: ['attack','move'],H: ['heal','move'],R: ['ranged_attack','move'] };

export function missionBody(home: Room,role: MissionRole): BodyPart[] {
  return missionEquipment(home,role).body;
}

function missionEquipment(home: Room,role: MissionRole,policy?: MissionBoostPolicy) {
  const cap = role === 'S' ? 50 : 900;
  const budget = Math.min(home.energyCapacityAvailable,cap);
  const pattern = recruitPattern(role,budget);
  return missionArmoredEquipment(role,repeatedBody(pattern,budget),pattern,budget,policy);
}

function recruitPattern(role: MissionRole,budget: number): BodyPart[] {
  if (role === 'T' && budget < 330) return recipe.M;
  if (role === 'L' && budget < 500) return recipe.H;
  if (role === 'K' && budget < 500) return recipe.R;
  return recipe[role];
}

export function reconcileMissionRecruitment(state: StatePort,runs: readonly MissionRun[],homes: Iterable<string>) {
  const wanted = new Map<string,string>();
  const population = runs.length ? observePopulation() : [];
  for (const run of runs) {
    run.roster.forEach(({ home,role },index) => {
      const room = Game.rooms[home], owner = missionUnitOwner(run.id,index);
      if (!room?.controller?.my) return;
      const equipment = missionEquipment(room,role,run.boost);
      if (!equipment.body.length) return;
      wanted.set(owner,home);
      reconcileRenewableFleet(state,{ home,target: home,owner,desired: 1,enabled: true,maximum: 1,priority: run.priority,priorityStep: index,...equipment },
        population,[],Game.time);
    });
  }
  cancelUnused(state,homes,wanted);
  return wanted;
}

function cancelUnused(state: StatePort,homes: Iterable<string>,wanted: ReadonlyMap<string,string>) {
  for (const home of homes) {
    if (state.read('spawning/' + home) === undefined) continue;
    const queue = createSpawnQueue(state,home);
    const obsolete = queue.list().filter(item => item.owner.startsWith(missionPrefix) && !wanted.has(item.owner));
    if (obsolete.length) queue.cancelOwners(new Set(obsolete.map(item => item.owner)));
  }
}
