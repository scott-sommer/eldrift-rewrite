import { createFleetEvacuation } from './evacuation';
import { prioritizeRemoteService } from '../../../core/scheduling/remote-service-order';
import { retireLostRemoteHomes } from './lost-homes';
import { nativeRemoteActorGroups } from './actor-roster';
import type { RemoteServiceMovement } from '../service-movement';
import { createActorCycles } from './actor-cycles';
import { fleetServicePlan, fleetServiceOptions } from './service-policy';
import type { RemoteFleetBirthPolicy } from '../startup/model';
import type { StatePort } from '../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../config/model';
import type { TaskDefinition } from '../../../persistence/tasks/schema';
import type { EmpireFeature } from '../../runtime-model';
import type { createNativeDispatch } from '../../native-dispatch';
import { createRemoteActorCursor } from '../../../features/remotes/fleet/actor-cursor';
import { remoteFleetIdentity } from '../../../features/remotes/fleet/identity';
import { createRemoteFleetStore } from '../../../features/remotes/fleet/store';
import type { RemoteFleetProfile } from '../../../features/remotes/fleet/model';
import { resolveRemoteFleetAssignment } from '../../../features/remotes/fleet/authority';
import { createRemoteAssignmentStore } from '../../../features/remotes/assignment-store';
import { remoteMiningDemand } from '../../../features/remotes/assignment-demand';
import { settleRemoteFleetTransfers } from './confirmations';
import { remoteFleetWorkEnabled } from './spawn-policy';
import { healthyRemoteActor } from './health';
export type RemoteActorSliceObserver = (start: number,deadline: number,home?: string) => void;
type RemoteActorServices = Pick<RemoteFleetBirthPolicy,'service' | 'trace'>;
export function createNativeRemoteActors(state: StatePort, dispatch: ReturnType<typeof createNativeDispatch>, config: (home: string) => Readonly<RuntimeConfig>,
  definitions: Readonly<Record<string,TaskDefinition>>, services?: RemoteActorServices,serviceMovement?: RemoteServiceMovement,observeSlice?: RemoteActorSliceObserver): EmpireFeature {
  const cursor = createRemoteActorCursor(state);
  return { id: 'remote-actors',scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    retireLostRemoteHomes(state,Object.values(Game.rooms),Game.time);
    const groups = nativeRemoteActorGroups();
    if (!groups.length) return;
    settleRemoteFleetTransfers(state,groups.flatMap(group => group.creeps),definitions);
    const budget = Math.max(context.config.values.remoteWorkerCpuBudget,...[...context.rooms.values()].map(room => room.values.remoteWorkerCpuBudget));
    const start = Game.cpu.getUsed(), deadline = Math.min(start+budget,Game.cpu.tickLimit*0.9);
    const guard = () => Game.cpu.getUsed() < deadline;
    observeSlice?.(start,deadline);
    for (const group of cursor.order(groups)) {
      if (!guard()) break;
      const policy = context.rooms.get(group.name)?.values ?? config(group.name);
      runHomeActors(state,dispatch,group.name,group.creeps,policy,definitions,guard,services,serviceMovement,observeSlice);
      cursor.save(group.name);
    }
  } };
}
function runHomeActors(state: StatePort, dispatch: ReturnType<typeof createNativeDispatch>, home: string, creeps: Creep[], policy: Readonly<RuntimeConfig>,
  definitions: Readonly<Record<string,TaskDefinition>>, parentGuard: () => boolean, services?: RemoteActorServices,serviceMovement?: RemoteServiceMovement,observeSlice?: RemoteActorSliceObserver): void {
  const start = Game.cpu.getUsed(), deadline = start+policy.remoteWorkerCpuBudget;
  const guard = () => parentGuard() && Game.cpu.getUsed() < deadline;
  observeSlice?.(start,deadline,home);
  const profiles = createRemoteFleetStore(state,home).read().actors, assignments = createRemoteAssignmentStore(state), cursor = createRemoteActorCursor(state,home);
  const ownedHome = Game.rooms[home]?.controller?.my === true;
  const evacuation = createFleetEvacuation(state,dispatch,home,policy,definitions);
  let deferred: boolean;
  function admittedGuard(): boolean { const available = guard(); if (!available) deferred = true; return available; }
  const cycles = createActorCycles({ state,dispatch,home,policy,definitions,guard: admittedGuard,...(serviceMovement ? { serviceMovement } : {}),...(services?.trace ? { trace: (owner: string,unit: string,phase: string) => traceActor(services,profiles.find(profile => profile.owner === owner),unit,phase) } : {}) });
  const ordered = cursor.order(creeps);
  for (const creep of prioritizeRemoteService(ordered,Game.time,creep => remoteFleetIdentity(creep.memory.population!.owner)?.kind)) {
    if (!guard()) { traceActor(services,profiles.find(actor => actor.owner === creep.memory.population!.owner),creep.name,'deferred'); break; }
    const owner = creep.memory.population!.owner, identity = remoteFleetIdentity(owner)!, profile = profiles.find(actor => actor.owner === owner);
    traceActor(services,profile,creep.name,'begin');
    const selected = ownedHome ? actorService(profile,policy,services) : null, service = fleetServiceOptions(selected);
    const lease = selected !== null && active(creep,profile,policy) ? resolveRemoteFleetAssignment(assignments,profile!,Game.time) : undefined;
    const demand = lease && remoteMiningDemand(lease,Game.time,identity.source);
    deferred = false; traceActor(services,profile,creep.name,'execute');
    if (!evacuation.continue(creep,admittedGuard)) {
      const cycle = cycles(owner,identity.kind,service);
      traceActor(services,profile,creep.name,'cycle');
      cycle.run(creep,demand);
      if (!ownedHome) evacuation.start(creep,admittedGuard);
    }
    traceActor(services,profile,creep.name,'done');
    if (deferred) { traceActor(services,profile,creep.name,'yield'); break; }
    cursor.save(creep.name);
  }
}
function active(creep: Creep, profile: RemoteFleetProfile | undefined, config: Readonly<RuntimeConfig>): boolean {
  return !!profile?.desired && remoteFleetWorkEnabled(config)
    && healthyRemoteActor(creep,profile) && (creep.ticksToLive ?? 0) > profile.retireTicks;
}

function actorService(profile: RemoteFleetProfile | undefined, config: Readonly<RuntimeConfig>, services: RemoteActorServices | undefined) {
  return profile && services?.service ? fleetServicePlan(profile,services.service(profile,config)) : undefined;
}

function traceActor(services: RemoteActorServices | undefined, profile: RemoteFleetProfile | undefined, name: string, phase: string): void {
  if (profile) services?.trace?.(profile,'actor:'+name+':'+phase);
}
