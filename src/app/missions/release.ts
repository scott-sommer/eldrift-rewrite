import { createSpawnQueue } from '../../features/population/spawn-queue';
import { missionUnitOwner } from '../../features/missions/run-model';
import type { MissionRun } from '../../features/missions/run-model';
import type { StatePort } from '../../persistence/versioned-state';

export function missionReleased(state: StatePort,run: MissionRun): boolean {
  const owners = new Set(run.roster.map((_member,index) => missionUnitOwner(run.id,index)));
  if (Object.values(Game.creeps).some(unit => owners.has(unit.memory.population?.owner ?? ''))) return false;
  const homes = new Set(run.roster.map(member => member.home));
  return [...homes].every(home => !createSpawnQueue(state,home).list().some(item => owners.has(item.owner)));
}
