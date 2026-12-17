import { createSpawnQueue } from '../../features/population/spawn-queue';
import { observePopulation } from '../../adapters/screeps/population';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { createControllerSigns,signOwner } from '../../features/operator/controller-signs';
import type { SignRequest } from '../../features/operator/controller-signs';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { settledAtHome } from '../defense/remote-actor';

const prefix = 'controller-sign:';
type Dispatch = ReturnType<typeof createNativeDispatch>;

export function createNativeSigning(state: StatePort,getDispatch: () => Dispatch) {
  const signs = createControllerSigns(state);
  let authorized = new Set<string>(),checked = -1;
  const feature: EmpireFeature = { id: 'controller-signing',scope: 'empire',urgency: 'urgent',interval: 1,run() {
    const requests = signs.read();
    if (!requests.length) return;
    const clean = checked < 0 || Game.time % 25 === 0;
    authorized = new Set();
    checked = Game.time;
    const pending = requests.filter(request => request.status === 'pending');
    const units = pending.length ? observePopulation() : [];
    const byOwner = new Map(pending.map(request => [signOwner(request.home,request.target),request]));
    for (const [owner,request] of byOwner) {
      if (maintain(request,owner,units)) authorized.add(owner);
    }
    if (clean) clearObsolete(state,requests);
    drive(getDispatch(),byOwner,authorized);
  } };

  function maintain(request: SignRequest,owner: string,units: ReturnType<typeof observePopulation>) {
    const home = Game.rooms[request.home];
    if (!home?.controller?.my) return false;
    const result = signDisposition(request,home.controller.owner!.username);
    if (result === 'signed' || result === 'blocked') signs.settle(request.home,request.target,result);
    const enabled = result === 'ready';
    reconcileRenewableFleet(state,{ home: request.home,target: request.home,owner,desired: 1,enabled,
      maximum: 1,priority: 35,priorityStep: 0,body: ['move'] },units,[],Game.time);
    return enabled;
  }

  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(prefix)) return true;
    return checked === Game.time && authorized.has(request.owner) && request.home === request.room
      && request.owner.startsWith(prefix + request.room + ':') && Game.rooms[request.room]?.controller?.my === true;
  } };
}

function clearObsolete(state: StatePort,requests: readonly SignRequest[]) {
  for (const request of requests) {
    if (request.status === 'pending' || state.read('spawning/' + request.home) === undefined) continue;
    createSpawnQueue(state,request.home).cancelOwners(new Set([signOwner(request.home,request.target)]));
  }
}

function signDisposition(request: SignRequest,username: string) {
  const view = Game.rooms[request.target], controller = view?.controller;
  if (view && !controller) return 'blocked';
  const sign = controller?.sign;
  if (sign) return sign.username === username && sign.text === request.text ? 'signed' : 'blocked';
  return controller?.reservation ? 'waiting' : 'ready';
}

function drive(dispatch: Dispatch,requests: ReadonlyMap<string,SignRequest>,authorized: ReadonlySet<string>) {
  if (authorized.size) dispatch.activate();
  for (const unit of Object.values(Game.creeps)) {
    const identity = unit.memory.population;
    if (unit.spawning || !identity?.owner.startsWith(prefix)) continue;
    const request = requests.get(identity.owner);
    if (request && authorized.has(identity.owner)) {
      dispatch.activate();
      signTarget(dispatch,unit,identity.owner,request);
    } else if (!settledAtHome(unit,identity.home) && Game.rooms[identity.home]?.controller?.my) {
      dispatch.activate();
      approach(dispatch,unit,identity.owner,{ room: identity.home,x: 25,y: 25 },20);
    }
  }
}

function signTarget(dispatch: Dispatch,unit: Creep,owner: string,request: SignRequest) {
  const controller = Game.rooms[request.target]?.controller;
  if (controller && unit.pos.isNearTo(controller)) {
    dispatch.controllers.sign(unit,controller,request.text,owner);
    return;
  }
  const anchor = controller ? movementPosition(controller.pos) : { room: request.target,x: request.x,y: request.y };
  approach(dispatch,unit,owner,anchor,1);
}

function approach(dispatch: Dispatch,unit: Creep,owner: string,destination: { room: string; x: number; y: number },range: number) {
  dispatch.movement.move(unit,{ owner,destination,range,
    policy: { version: 'controller-sign',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
