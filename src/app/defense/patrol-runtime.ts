import { createMissionRunStore } from '../../features/missions/run-store';
import { observePopulation } from '../../adapters/screeps/population';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { createPatrolRoutes,patrolOwner } from '../../features/defense/patrol-routes';
import type { PatrolRoute } from '../../features/defense/patrol-routes';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { runPatrol } from './patrol-actor';
import { readPatrolMarkers } from './patrol-operator';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function createNativePatrols(state: StatePort,getDispatch: () => Dispatch) {
  const saved = createPatrolRoutes(state), missions = createMissionRunStore(state);
  let authorized = new Set<string>(), checked = -1;
  const feature: EmpireFeature = { id: 'named-patrol',scope: 'empire',urgency: 'urgent',interval: 1,run({ rooms }) {
    const routes = activeRoutes(saved.read());
    dropPairedRoutes(routes,missions.read);
    const units = routes.size ? observePopulation() : [];
    const clean = routes.size > 0 || authorized.size > 0 || checked < 0;
    authorized = new Set();
    checked = Game.time;
    for (const [owner,route] of routes) {
      const origin = Game.rooms[route.home], settings = rooms.get(route.home);
      if (!origin?.controller?.my || !settings) continue;
      const budget = Math.min(origin.energyCapacityAvailable,settings.values.patrolBodyBudget);
      if (maintain(state,route,owner,budget,units)) authorized.add(owner);
    }
    if (clean) cancelObsolete(state,authorized);
    act(getDispatch(),routes,rooms);
  } };
  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith('patrol:')) return true;
    return checked === Game.time && authorized.has(request.owner) && request.home === request.room
      && request.owner.startsWith('patrol:' + request.room + ':') && Game.rooms[request.room]?.controller?.my === true;
  } };
}

function dropPairedRoutes(routes: Map<string,PatrolRoute>,read: ReturnType<typeof createMissionRunStore>['read']) {
  if (!routes.size) return;
  for (const run of read()) {
    const stage = run.plan.stages[0];
    if (run.status === 'active' && stage?.kind === 'Escort' && stage.mode === 'patrol') routes.delete(patrolOwner(stage.position.room,stage.squad));
  }
}

function activeRoutes(durable: readonly PatrolRoute[]) {
  const result = new Map(durable.map(route => [patrolOwner(route.home,route.name),route]));
  for (const { route } of readPatrolMarkers()) {
    const owner = patrolOwner(route.home,route.name);
    if (!result.has(owner)) result.set(owner,route);
  }
  return result;
}

function maintain(state: StatePort,route: PatrolRoute,owner: string,budget: number,units: ReturnType<typeof observePopulation>) {
  const body = budget >= 500 ? repeatedBody(['ranged_attack','heal','move','move'],budget)
    : repeatedBody(['ranged_attack','move'],budget);
  reconcileRenewableFleet(state,{ home: route.home,target: route.home,owner,body,desired: 1,enabled: body.length > 0,
    maximum: 1,priority: 11,priorityStep: 0 },units,[],Game.time);
  return body.length > 0;
}

function cancelObsolete(state: StatePort,authorized: ReadonlySet<string>) {
  for (const room of Object.values(Game.rooms).filter(room => room.controller?.my)) {
    if (state.read('spawning/' + room.name) === undefined) continue;
    const queue = createSpawnQueue(state,room.name);
    const dead = queue.list().filter(item => item.owner.startsWith('patrol:') && !authorized.has(item.owner));
    if (dead.length) queue.cancelOwners(new Set(dead.map(item => item.owner)));
  }
}

function act(dispatch: Dispatch,routes: ReadonlyMap<string,PatrolRoute>,rooms: Parameters<EmpireFeature['run']>[0]['rooms']) {
  if (routes.size) dispatch.activate();
  for (const unit of Object.values(Game.creeps)) {
    const identity = unit.memory.population;
    if (!identity?.owner.startsWith('patrol:')) continue;
    const config = rooms.get(identity.home);
    if (!config || !Game.rooms[identity.home]?.controller?.my) continue;
    dispatch.activate();
    runPatrol(dispatch,unit,identity.owner,identity.home,config.values.allies,routes.get(identity.owner));
  }
}
