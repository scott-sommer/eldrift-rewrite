import { settleDefenderBoosts } from './home-boost-settlement';
import { homeDefenderEquipment } from '../../features/defense/home-boosts';
import { planHomeRamparts } from './home-ramparts';
import type { HomeGuard } from './home-ramparts';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import { observePopulation } from '../../adapters/screeps/population';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { RuntimeConfig } from '../../config/model';
import { homeDefenderDemand } from '../../features/defense/home-response';
import type { HomeDefenderRole } from '../../features/defense/home-response';
import { invaderPressure } from '../../features/defense/remote-response';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { RoomFeature } from '../runtime-model';
import { homeDefenseMarker } from './home-marker';
import { runHomeDefender } from './home-defender';

type Dispatch = ReturnType<typeof createNativeDispatch>;
const prefix = 'home-defense:';
const roles = ['melee','ranged'] as const;
const ownerFor = (role: HomeDefenderRole,room: string) => prefix + role + ':' + room;

export function createNativeHomeDefense(state: StatePort,getDispatch: () => Dispatch) {
  const authorized = new Map<string,number>();
  const feature: RoomFeature = { id: 'home-defense',scope: 'owned',urgency: 'urgent',interval: 1,run({ room,config }) {
    const live = Game.rooms[room.name];
    if (!live?.controller?.my) return;
    const marker = homeDefenseMarker(room.name), settings = config.values;
    const waiting = settleDefenderBoosts(state,room.name,new Set(roles.map(role => ownerFor(role,room.name))));
    if (!marker && !settings.homeDefenseEnabled) {
      clearStandingOrders(state,room.name);
      return;
    }
    const threats = observeThreats(live,room.threats.map(unit => unit.id));
    const plan = planDefense(live,settings,threats,marker?.count ?? 0);
    const rally = marker?.position ?? live.controller.pos;
    for (const role of roles) maintain(role,live.name,plan);
    const guards = observeGuards(live.name).filter(({ unit }) => !waiting.has(unit.id) && !unit.memory.industryBoostBirth);
    const posts = settings.homeDefenseRampartsEnabled ? planHomeRamparts(live,guards,threats) : new Map<string,RoomPosition>();
    drive(getDispatch(),guards,rally,live.controller.pos,threats,posts);
  } };
  function maintain(role: HomeDefenderRole,room: string,plan: ReturnType<typeof planDefense>) {
    const owner = ownerFor(role,room), desired = plan.desired[role];
    const active = desired > 0 && plan.equipment[role].body.length > 0;
    if (active) authorized.set(owner,Game.time);
    else authorized.delete(owner);
    recruit(state,room,owner,role,desired,plan);
    if (active) getDispatch().activate();
  }

  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(prefix)) return true;
    return authorized.get(request.owner) === Game.time && request.home === request.room
      && roles.some(role => ownerFor(role,request.room) === request.owner) && Game.rooms[request.room]?.controller?.my === true;
  } };
}

function planDefense(room: Room,settings: Readonly<RuntimeConfig>,threats: readonly Creep[],standing: number) {
  const budget = Math.min(room.energyCapacityAvailable,settings.homeDefenseBodyBudget);
  const maximum = settings.homeDefenseMaximumUnits;
  const threatPressure = settings.homeDefenseEnabled ? pressure(threats) : 0;
  const equipment = {
    melee: homeDefenderEquipment('melee',budget,threatPressure,settings),
    ranged: homeDefenderEquipment('ranged',budget,threatPressure,settings),
  };
  return { maximum,equipment,units: observePopulation(),desired: homeDefenderDemand(threatPressure,standing,maximum,budget) };
}

function clearStandingOrders(state: StatePort,room: string) {
  if (state.read('spawning/' + room) === undefined) return;
  createSpawnQueue(state,room).cancelOwners(new Set(roles.map(role => ownerFor(role,room))));
}

function recruit(state: StatePort,home: string,owner: string,role: HomeDefenderRole,desired: number,
  plan: ReturnType<typeof planDefense>) {
  const equipment = plan.equipment[role];
  reconcileRenewableFleet(state,{ home,target: home,owner,...equipment,desired,enabled: equipment.body.length > 0,
    maximum: plan.maximum,priority: role === 'melee' ? 7 : 8,priorityStep: 1 },plan.units,[],Game.time);
}

function observeGuards(room: string): HomeGuard[] {
  return roles.flatMap(role => {
    const owner = ownerFor(role,room);
    return Object.values(Game.creeps).filter(unit => unit.memory.population?.owner === owner)
      .map(unit => ({ unit,owner,role }));
  });
}

function drive(dispatch: Dispatch,guards: readonly HomeGuard[],rally: RoomPosition,recovery: RoomPosition,
  threats: readonly Creep[],posts: ReadonlyMap<string,RoomPosition>) {
  if (guards.length) dispatch.activate();
  for (const { unit,owner,role } of guards) runHomeDefender(dispatch,unit,owner,role,rally,recovery,threats,posts.get(unit.id));
}

function observeThreats(room: Room,identities: readonly string[]) {
  const ids = new Set(identities);
  return ids.size ? room.find(FIND_HOSTILE_CREEPS).filter(unit => ids.has(unit.id)) : [];
}

function pressure(threats: readonly Creep[]) {
  return invaderPressure(threats.map(unit => ({ attack: unit.getActiveBodyparts(ATTACK),ranged: unit.getActiveBodyparts(RANGED_ATTACK),
    heal: unit.getActiveBodyparts(HEAL),work: unit.getActiveBodyparts(WORK),claim: unit.getActiveBodyparts(CLAIM) })));
}
