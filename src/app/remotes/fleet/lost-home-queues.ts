import { createSpawnQueue } from '../../../features/population/spawn-queue';
import { spawnQueueSchema } from '../../../features/population/spawn-schema';
import { remoteFleetIdentity } from '../../../features/remotes/fleet/identity';
import { stateKey } from '../../../persistence/state-key';
import { peekState } from '../../../persistence/versioned-state';
import type { StatePort } from '../../../persistence/versioned-state';

type RoomOwnership = Pick<Room,'name' | 'controller'>;

/** A visible unowned controller proves loss. Missing vision alone cannot cancel a queue. */
export function clearLostRemoteFleetQueues(state: StatePort,rooms: readonly RoomOwnership[]): void {
  for (const room of rooms) {
    if (!room.controller || room.controller.my) continue;
    const queue = peekState(state,stateKey('spawning',room.name),spawnQueueSchema(room.name));
    if (!queue) continue;
    const owners = new Set(queue.requests.map(request => request.owner)
      .filter(owner => remoteFleetIdentity(owner)?.home === room.name));
    if (owners.size) createSpawnQueue(state,room.name).cancelOwners(owners);
  }
}
