import { createVassalStore } from '../../../features/operator/vassals';
import type { Vassal } from '../../../features/operator/vassals';
import { vassalSuspended } from '../../../features/operator/vassal-incidents';
import { createRemoteAssignmentStore } from '../../../features/remotes/assignment-store';
import { remoteFleetIdentity } from '../../../features/remotes/fleet/identity';
import { reservationIdentity } from '../../../features/remotes/reservation/identity';
import type { StatePort } from '../../../persistence/versioned-state';
import type { EmpireFeature } from '../../runtime-model';

export function createNativeVassalDefense(state: StatePort): EmpireFeature {
  const vassals = createVassalStore(state), assignments = createRemoteAssignmentStore(state);
  return { id: 'vassal-defense',scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    for (const entry of vassals.read()) {
      if (!Game.rooms[entry.home]?.controller?.my) continue;
      const allies = (context.rooms.get(entry.home) ?? context.config).values.allies;
      const current = observe(entry,allies);
      if (!vassalSuspended(current,Game.time) || assignments.owner(entry.room,Game.time)?.home !== entry.home) continue;
      assignments.reconcile({ home: entry.home,tick: Game.time,expectedRevision: assignments.read().revision,
        lifetime: 1,scope: [entry.room],plans: [] });
    }
  } };
  function observe(entry: Vassal,allies: readonly string[]): Vassal {
    const view = Game.rooms[entry.room];
    if (!view || vassalSuspended(entry,Game.time) || !playerAttack(view,entry,allies)) return entry;
    return vassals.attack(entry,Game.time) ?? entry;
  }
}

function playerAttack(view: Room,entry: Vassal,allies: readonly string[]): boolean {
  const hostileIds = new Set<string>(view.find(FIND_HOSTILE_CREEPS)
    .filter(creep => !['Invader','Source Keeper',...allies].includes(creep.owner.username)).map(creep => creep.id));
  if (!hostileIds.size) return false;
  const workerIds = new Set<string>(view.find(FIND_MY_CREEPS).filter(creep => sponsoredWorker(creep,entry)).map(creep => creep.id));
  return workerIds.size > 0 && view.getEventLog().some(event => event.event === EVENT_ATTACK && event.data.damage > 0
    && hostileIds.has(event.objectId) && workerIds.has(event.data.targetId));
}

function sponsoredWorker(creep: Creep,entry: Vassal): boolean {
  const owner = creep.memory.population?.owner ?? '';
  const identity = remoteFleetIdentity(owner) ?? reservationIdentity(owner);
  return identity?.home === entry.home && identity.room === entry.room;
}
