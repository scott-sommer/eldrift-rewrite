import { createSpawnQueue } from '../../features/population/spawn-queue';
import { observePopulation } from '../../adapters/screeps/population';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { EffectiveConfig, RuntimeConfig } from '../../config/model';
import { createRemoteResponseStore } from '../../features/defense/response-store';
import type { RemoteResponse } from '../../features/defense/response-store';
import { responseDemand } from '../../features/defense/remote-response';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createRemoteAssignmentStore } from '../../features/remotes/assignment-store';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { runRemoteDefender, settledAtHome } from './remote-actor';
import { observeRemoteContact } from './remote-observation';
import type { RemoteContact } from './remote-observation';

type Dispatch = ReturnType<typeof createNativeDispatch>;
const prefix = 'remote-defense:';
const ownerFor = (target: string,kind: string) => prefix + kind + ':' + target;

export function createNativeRemoteDefense(state: StatePort,getDispatch: () => Dispatch) {
  const store = createRemoteResponseStore(state), leases = createRemoteAssignmentStore(state);
  const feature: EmpireFeature = { id: 'remote-defense',scope: 'empire',urgency: 'urgent',interval: 1,run({ rooms }) {
    const prior = store.read();
    if (!prior.length && ![...rooms.values()].some(settings => settings.values.remoteDefenseEnabled)) return;
    const targets = new Map(prior.map(item => [item.target,item.home]));
    const active = leases.read().assignments.filter(item => item.expiresAt > Game.time);
    for (const lease of active) {
      if (rooms.get(lease.home)?.values.remoteDefenseEnabled) targets.set(lease.plan.room,lease.home);
    }
    const units = observePopulation();
    const next: RemoteResponse[] = [];
    for (const [target,home] of targets) {
      const previous = prior.find(item => item.target === target);
      const entry = runResponse(state,getDispatch(),rooms,units,home,target,previous);
      if (entry) next.push(entry);
    }
    if (prior.length || next.length) store.replace(next);
  } };
  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(prefix)) return true;
    return store.read().some(item => item.home === request.room && item.target === request.home
      && ownerFor(item.target,item.kind) === request.owner && item.observedAt === Game.time
      && (item.kind === 'invader' || item.kind === 'core'));
  } };
}

function runResponse(state: StatePort,dispatch: Dispatch,rooms: ReadonlyMap<string,EffectiveConfig>,
  units: ReturnType<typeof observePopulation>,home: string,target: string,previous?: RemoteResponse) {
  const settings = rooms.get(home)?.values, origin = Game.rooms[home];
  const owners = responseOwners(target);
  const actors = Object.values(Game.creeps).filter(unit => owners.has(unit.memory.population?.owner ?? ''));
  const contact = observeContact(origin,Game.rooms[target],settings);
  if (!contact && !previous && !actors.length) return;
  if (previous && previous.home !== home) createSpawnQueue(state,previous.home).cancelOwners(owners);
  if (origin?.controller?.my && settings) recruit(state,origin,target,settings,contact,units);
  driveResponders(dispatch,actors,home,target,contact);
  return retainResponse(home,target,actors,settings,contact,previous);
}

function responseOwners(target: string) { return new Set([ownerFor(target,'invader'),ownerFor(target,'core')]); }

function observeContact(home: Room | undefined,target: Room | undefined,settings: RuntimeConfig | undefined) {
  if (settings?.remoteDefenseEnabled && home?.controller?.my && target) {
    return observeRemoteContact(target,settings.allies,home.controller.owner!.username);
  }
}

function driveResponders(dispatch: Dispatch,actors: readonly Creep[],home: string,target: string,contact?: RemoteContact) {
  if (actors.length || contact?.targets.length) dispatch.activate();
  const active = ownerFor(target,contact?.kind ?? '');
  for (const actor of actors) {
    const owner = actor.memory.population!.owner;
    runRemoteDefender(dispatch,actor,owner,home,target,owner === active ? contact : undefined);
  }
}

function retainResponse(home: string,target: string,actors: readonly Creep[],settings?: RuntimeConfig,
  contact?: RemoteContact,previous?: RemoteResponse) {
  if (contact && settings) return { home,target,kind: contact.kind,pressure: contact.pressure,healing: contact.healing,
    observedAt: Game.time,expiresAt: Game.time+settings.remoteDefenseIntelLifetime };
  if (previous && previous.expiresAt > Game.time && actors.some(actor => !settledAtHome(actor,home))) return previous;
}

function recruit(state: StatePort,home: Room,target: string,settings: Readonly<RuntimeConfig>,contact: RemoteContact | undefined,
  units: ReturnType<typeof observePopulation>) {
  const budget = Math.min(home.energyCapacityAvailable,settings.remoteDefenseBodyBudget);
  const limit = settings.remoteDefenseMaximumUnits;
  const queue = createSpawnQueue(state,home.name);
  const activeOwner = ownerFor(target,contact?.kind ?? '');
  const obsolete = responseOwners(target);
  obsolete.delete(activeOwner);
  queue.cancelOwners(obsolete);
  if (!contact || !['invader','core'].includes(contact.kind)) return;
  const demand = responseDemand(contact.kind,contact.pressure,contact.healing,limit,budget);
  reconcileRenewableFleet(state,{ home: home.name,target,desired: demand.desired,enabled: !!contact?.targets.length && demand.body.length > 0,
    owner: activeOwner,maximum: limit,priority: 4,priorityStep: 1,body: demand.body },units,[],Game.time);
}
