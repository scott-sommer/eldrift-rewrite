import { nativeRemoteActorGroups } from '../../../fleet/actor-roster';
import { remoteFleetIdentity } from '../../../../../features/remotes/fleet/identity';
import { createRemoteActorCursor } from '../../../../../features/remotes/fleet/actor-cursor';
import { projectCourierDispatch } from '../../../../../capabilities/economy/startup/home/courier-dispatch';
import type { StartupHomeProjectInput } from '../../../../../capabilities/economy/startup/home/model';
import type { StatePort } from '../../../../../persistence/versioned-state';

/** Opening-only roster and persisted cursor. Visit capacity remains a caller-supplied scenario assumption. */
export function observeHomeCourierDispatch(state: StatePort,input: StartupHomeProjectInput,visitLimits: readonly number[]) {
  if (input.spawning.requests.length) return { status: 'deferred' as const,reason: 'prospective-birth-roster' };
  const home = input.spawning.room,group = nativeRemoteActorGroups().find(group => group.name === home);
  if (!group) return { status: 'deferred' as const,reason: 'empty-dispatch-roster' };
  const couriers = new Set(input.sources.flatMap(source => source.initial?.couriers.map(courier => courier.id) ?? []));
  if ([...couriers].some(name => !group.creeps.some(creep => creep.name === name))) return { status: 'deferred' as const,reason: 'unknown-courier-dispatch' };
  const roster = group.creeps.map(creep => ({
    name: creep.name,role: remoteFleetIdentity(creep.memory.population!.owner)!.kind,activeAt: 0,expiresAt: creep.ticksToLive ?? 0,...(couriers.has(creep.name) ? { request: creep.name } : {}),
  }));
  if (roster.some(actor => actor.expiresAt <= 0)) return { status: 'deferred' as const,reason: 'unknown-dispatch-lifetime' };
  const after = createRemoteActorCursor(state,home).read();
  return { status: 'ready' as const,after,roster,frames: projectCourierDispatch(roster,after,visitLimits,Game.time) };
}
