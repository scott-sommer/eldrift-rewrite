import { createNativeMiner } from '../../adapters/screeps/mining';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { createNativeTransfer } from '../../adapters/screeps/transfer';
import { observeTransfer } from '../../adapters/screeps/transfer-observation';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import type { RuntimeConfig } from '../../config/model';
import { createKeeperAssignments,extractionActors,keeperActive } from '../../features/expeditions/keeper-assignments';
import type { KeeperAssignment,KeeperExtraction } from '../../features/expeditions/keeper-assignments';
import { keeperHarvestUntil,observeKeeperFacts } from '../../features/expeditions/keeper-patrol';
import { createTransferJournal } from '../../features/logistics/transfer-journal';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { observeNativeIntel } from '../native-intel-observation';
import type { EmpireFeature } from '../runtime-model';
import { keeperInside,keeperShelter } from './shelter';
import { keeperCorridor } from './route';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Store = ReturnType<typeof createKeeperAssignments>;
type Depot = StructureStorage | StructureTerminal;
const unit = (id: string) => Game.getObjectById(id as Id<Creep>);
const ownerOf = (plan: KeeperAssignment) => 'keeper-extraction:'+plan.room;

interface Site {
  plan: KeeperAssignment;
  work: KeeperExtraction;
  home: Room;
  depot: Depot | undefined;
  config: Readonly<RuntimeConfig>;
}

export function createNativeKeeperExtraction(state: StatePort,dispatch: Dispatch) {
  const store = createKeeperAssignments(state);
  const feature: EmpireFeature = { id: 'keeper-extraction',scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    for (const plan of store.read()) {
      const work = plan.extraction;
      if (!work) continue;
      const workers = extractionActors(plan).map(unit);
      const shelter = keeperShelter(state,context,plan.home,plan.room,workers,work.station.resource as ResourceConstant);
      if (shelter) {
        const depot = shelter.home.name === plan.home ? usableDepot(Game.getObjectById(work.depot as Id<Depot>)) : undefined;
        runSite(state,dispatch,store,{ plan,work,...shelter,depot },workers);
      } else if (workers.every(creep => !creep)) {
        const settled = extractionActors(plan).every(id => settle(state,id,ownerOf(plan)));
        store.advanceExtraction(plan.room,Game.time,settled);
      }
    }
  } };
  return { feature,claim() {
    for (const plan of store.read()) for (const id of extractionActors(plan)) {
      const creep = unit(id);
      if (creep?.my) dispatch.arbiter.claim(creep.name,ownerOf(plan));
    }
  } };
}

function runSite(state: StatePort,dispatch: Dispatch,store: Store,site: Site,workers: readonly (Creep | null)[]) {
  const { plan,work } = site;
  const owner = ownerOf(plan);
  const settled = extractionActors(plan).map(id => settle(state,id,owner));
  const retired = workers.some(creep => !creep) || !site.depot || !keeperActive(plan) || plan.phase === 'recall' || Game.time >= plan.expiresAt-work.exitTicks;
  const finished = retired
    && workers.every((creep,index) => settled[index] && (!creep || returned(creep,site.home.name)));
  if (!store.advanceExtraction(plan.room,Game.time,finished) || finished) return;
  const deadline = retired ? undefined : safeDeadline(site);
  workers.forEach((creep,index) => {
    if (creep?.my && settled[index]) runWorker(state,dispatch,site,creep,deadline);
  });
}

function returned(creep: Creep,home: string) {
  return keeperInside(creep,home) && creep.store.getUsedCapacity() === 0;
}

function usableDepot(depot: Depot | null | undefined) {
  return depot?.my && depot.isActive() ? depot : undefined;
}

function deliveryDepot({ home,depot }: Site,resource: ResourceConstant) {
  return [depot,usableDepot(home.storage),usableDepot(home.terminal)]
    .find(candidate => candidate && candidate.store.getFreeCapacity(resource) > 0);
}

function safeDeadline({ plan,work,config }: Site) {
  const attacker = unit(plan.attacker), healer = unit(plan.healer);
  if (!attacker?.my || !healer?.my || !keeperInside(attacker,plan.room) || !keeperInside(healer,plan.room) || !healer.pos.isNearTo(attacker)) return;
  if (!healer.getActiveBodyparts(HEAL) || !(attacker.getActiveBodyparts(ATTACK)+attacker.getActiveBodyparts(RANGED_ATTACK))) return;
  const facts = observeKeeperFacts(observeNativeIntel(plan.room),Game.time,new Set(config.allies));
  const deadline = keeperHarvestUntil(facts,work.exitTicks);
  if (deadline !== undefined) return Math.min(deadline,plan.expiresAt-work.exitTicks);
}

function runWorker(state: StatePort,dispatch: Dispatch,site: Site,creep: Creep,deadline: number | undefined) {
  const { plan,work,home,config,depot } = site;
  const mineral = work.station.resource as ResourceConstant;
  const miner = creep.id === work.miner, cargo = creep.store.getUsedCapacity(mineral);
  const working = !!depot && mayWork(site,creep,deadline) && (miner || cargo === 0);
  const destination = working ? plan.room : home.name;
  const policy = keeperCorridor(state,home,creep.pos.roomName,destination,plan.room,config,!working);
  if (!policy) return;
  dispatch.activate();
  const owner = ownerOf(plan);
  if (working && miner && depot) {
    createNativeMiner(dispatch.arbiter,dispatch.movement)(creep,{ owner,station: work.station,
      tile: work.station.access[0]!,assigned: true,unsafe: false,retreat: movementPosition(depot.pos),policy });
  } else {
    moveCargo(state,dispatch,site,creep,policy,working);
  }
}

function moveCargo(state: StatePort,dispatch: Dispatch,site: Site,creep: Creep,policy: RoutePolicy,working: boolean) {
  const { plan,work } = site;
  const resource = work.station.resource as ResourceConstant, owner = ownerOf(plan);
  const journal = createTransferJournal(state,creep.id);
  const transfer = createNativeTransfer(dispatch.arbiter,dispatch.movement,journal.begin);
  const common = { owner,requestKey: owner,attemptId: owner+':'+creep.id+':'+Game.time,resource,policy };
  if (working) {
    transfer(creep,{ ...common,kind: 'withdraw',target: work.station.container!,position: work.station.access[0]!,
      service: work.collection,maximum: creep.store.getFreeCapacity(resource) });
    return;
  }
  const cargo = creep.store.getUsedCapacity(resource);
  const depot = cargo > 0 ? deliveryDepot(site,resource) : undefined;
  if (depot) {
    transfer(creep,{ ...common,kind: 'transfer',target: depot.id,position: movementPosition(depot.pos),maximum: cargo });
  } else if (!keeperInside(creep,site.home.name)) {
    const destination = site.depot ? movementPosition(site.depot.pos) : { room: site.home.name,x: 25,y: 25 };
    dispatch.movement.move(creep,{ owner,destination,range: site.depot ? 1 : 20,policy });
  }
}

function mayWork({ plan,work }: Site,creep: Creep,deadline: number | undefined) {
  if (deadline === undefined || creep.hits !== creep.hitsMax || (creep.ticksToLive ?? 0) <= work.exitTicks) return false;
  const travelReserve = creep.pos.roomName === plan.room ? 0 : work.approachTicks;
  return Game.time+travelReserve < deadline && (creep.ticksToLive ?? 0) > travelReserve+work.exitTicks;
}

function settle(state: StatePort,id: string,owner: string) {
  const journal = createTransferJournal(state,id), previous = journal.peek();
  if (previous?.attempt?.requestKey !== owner || previous.acknowledged) return true;
  const result = journal.settle(observeTransfer(previous.attempt));
  if (!result || result.status === 'waiting') return false;
  journal.acknowledge(previous.attempt.id);
  if (result.status === 'unknown') journal.retireUnknown(previous.attempt.id);
  return true;
}
