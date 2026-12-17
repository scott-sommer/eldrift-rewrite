import { createRemoteAssignmentStore } from '../../../features/remotes/assignment-store';
import { createSpawnQueue } from '../../../features/population/spawn-queue';
import { spawnQueueSchema } from '../../../features/population/spawn-schema';
import { remoteFleetIdentity } from '../../../features/remotes/fleet/identity';
import { stateKey } from '../../../persistence/state-key';
import { peekState } from '../../../persistence/versioned-state';
import type { StatePort } from '../../../persistence/versioned-state';

type RoomOwnership = Pick<Room,'name' | 'controller'>;

function clearQueue(state: StatePort,home: string): void {
  const queue = peekState(state,stateKey('spawning',home),spawnQueueSchema(home));
  if (!queue) return;
  const owners = new Set(queue.requests.map(request => request.owner).filter(owner => remoteFleetIdentity(owner)?.home === home));
  if (owners.size) createSpawnQueue(state,home).cancelOwners(owners);
}

/** Only a visible controller can prove ownership loss. Competing homes still acquire through ordinary discovery. */
export function retireLostRemoteHomes(state: StatePort,rooms: readonly RoomOwnership[],tick: number): void {
  const lost = rooms.filter(room => room.controller && !room.controller.my);
  if (!lost.length) return;
  const assignments = createRemoteAssignmentStore(state);
  let current = assignments.read();
  for (const { name } of lost) {
    if (current.assignments.some(lease => lease.home === name && lease.expiresAt > tick)) {
      const result = assignments.reconcile({ home: name,tick,expectedRevision: current.revision,lifetime: 1,plans: [] });
      if (result.status === 'applied') current = assignments.read();
    }
    clearQueue(state,name);
  }
}
