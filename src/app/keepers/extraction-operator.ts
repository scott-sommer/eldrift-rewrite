import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { RuntimeConfig } from '../../config/model';
import type { MiningStation } from '../../capabilities/mining/station';
import { createKeeperAssignments,keeperActive } from '../../features/expeditions/keeper-assignments';
import { actorsOf,createPowerAssignments } from '../../features/expeditions/power-assignments';
import { createTransferJournal } from '../../features/logistics/transfer-journal';
import type { StatePort } from '../../persistence/versioned-state';
import { routeIntel } from '../native-power-bank-route';
import { measureRemoteLeg } from '../remotes/assessment/travel';
import { keeperCorridor } from './route';

export interface KeeperWorkRequest { miner: string; hauler: string; source: string; container: string }
interface WorkSite {
  home: Room;
  depot: StructureStorage | StructureTerminal;
  miner: Creep;
  hauler: Creep;
  container: StructureContainer;
  station: MiningStation;
}

export function assignKeeperExtraction(state: StatePort,room: string,request: KeeperWorkRequest,config: Readonly<RuntimeConfig>) {
  const store = createKeeperAssignments(state), patrol = store.read().find(plan => plan.room === room);
  if (!patrol || !keeperActive(patrol) || patrol.extraction) return false;
  const site = observeSite(Game.rooms[patrol.home],room,request);
  if (!site || conflicts(state,site)) return false;
  return attachSite(state,store,room,site,config);
}

function attachSite(state: StatePort,store: ReturnType<typeof createKeeperAssignments>,room: string,site: WorkSite,config: Readonly<RuntimeConfig>) {
  const timings = forecastSite(state,site,config);
  const lifetime = Math.min(site.miner.ticksToLive ?? 0,site.hauler.ticksToLive ?? 0);
  if (!timings || lifetime <= timings.exitTicks+timings.approachTicks) return false;
  return store.attach(room,{ miner: site.miner.id,hauler: site.hauler.id,depot: site.depot.id,station: site.station,
    ...timings,lastTick: Game.time-1 });
}

function conflicts(state: StatePort,{ miner,hauler }: WorkSite) {
  const occupied = new Set(createPowerAssignments(state).read().flatMap(actorsOf));
  return [miner,hauler].some(unit => {
    const journal = createTransferJournal(state,unit.id).peek();
    return occupied.has(unit.id) || !!journal && (!journal.acknowledged || journal.result?.status === 'unknown');
  });
}

function observeSite(home: Room | undefined,room: string,request: KeeperWorkRequest): WorkSite | undefined {
  const view = Game.rooms[room];
  if (!home?.controller?.my || !view) return;
  const depot = home.storage ?? home.terminal;
  if (!depot?.my || !depot.isActive()) return;
  return observeWorkers(home,depot,view,request);
}

function observeWorkers(home: Room,depot: WorkSite['depot'],view: Room,request: KeeperWorkRequest): WorkSite | undefined {
  const miner = Game.creeps[request.miner], hauler = Game.creeps[request.hauler];
  if (!workerReady(miner,view.name,home.name) || !workerReady(hauler,view.name,home.name)) return;
  const container = Game.getObjectById(request.container as Id<StructureContainer>);
  if (container?.structureType !== STRUCTURE_CONTAINER || container.pos.roomName !== view.name) return;
  const station = observeStation(view,request.source,container,miner);
  if (station) return { home,depot,miner,hauler,container,station };
}

function workerReady(unit: Creep | undefined,target: string,home: string): unit is Creep {
  return !!unit?.my && !unit.spawning && [target,home].includes(unit.pos.roomName) && unit.hits === unit.hitsMax
    && unit.store.getUsedCapacity() === 0 && unit.store.getCapacity() > 0 && unit.getActiveBodyparts(MOVE) > 0
    && unit.body.every(part => !part.boost);
}

function observeStation(view: Room,id: string,container: StructureContainer,miner: Creep): MiningStation | undefined {
  const target = view.find(FIND_SOURCES).find(source => source.id === id) ?? view.find(FIND_MINERALS).find(mineral => mineral.id === id);
  const work = miner.getActiveBodyparts(WORK);
  if (!target || !target.pos.isNearTo(container) || !work) return;
  const position = movementPosition(target.pos), tile = movementPosition(container.pos);
  const common = { id: 'keeper:'+id,target: id,position,access: [tile],container: container.id,
    observedAt: Game.time,readyAt: Game.time+(target.ticksToRegeneration ?? 0),risk: 'safe' as const };
  if ('energy' in target) return { ...common,kind: 'energy',resource: RESOURCE_ENERGY,available: target.energy,throughput: work*HARVEST_POWER };
  const extractor = target.pos.lookFor(LOOK_STRUCTURES).find(item => item.structureType === STRUCTURE_EXTRACTOR && item.isActive());
  if (extractor) return { ...common,kind: 'mineral',resource: target.mineralType,available: target.mineralAmount,
    throughput: work*HARVEST_MINERAL_POWER,extractor: extractor.id };
}

function forecastSite(state: StatePort,{ home,depot,miner,hauler,container,station }: WorkSite,config: Readonly<RuntimeConfig>) {
  const room = station.position.room;
  const outward = keeperCorridor(state,home,home.name,room,room,config);
  const inward = keeperCorridor(state,home,room,home.name,room,config,true);
  if (!outward?.allowedRooms || !inward?.allowedRooms) return;
  const intel = routeIntel(state), matrices = createMatrixSnapshots();
  const guard = () => Game.cpu.getUsed() < Game.cpu.tickLimit;
  const measure = (unit: Creep,origin: RoomPosition,destination: RoomPosition,rooms: readonly string[],load: number,range: number,avoidStation = false) =>
    measureRemoteLeg(intel,{ origin: movementPosition(origin),destination: movementPosition(destination),range,blocked: avoidStation ? [movementPosition(container.pos)] : [],
      body: unit.body.map(part => part.type),load,clock: 'action' },[...rooms],2000,matrices,guard);
  const mined = measure(miner,depot.pos,container.pos,outward.allowedRooms,0,0);
  const collected = measure(hauler,depot.pos,container.pos,outward.allowedRooms,0,1,true);
  if (mined.status !== 'complete' || collected.status !== 'complete') return;
  const minerExit = measure(miner,container.pos,depot.pos,inward.allowedRooms,miner.store.getCapacity(),1);
  const haulOrigin = new RoomPosition(collected.arrival.x,collected.arrival.y,room);
  const haulExit = measure(hauler,haulOrigin,depot.pos,inward.allowedRooms,hauler.store.getCapacity(),1);
  if (minerExit.status !== 'complete' || haulExit.status !== 'complete') return;
  return { collection: collected.arrival,exitTicks: Math.max(minerExit.ticks,haulExit.ticks)+3,approachTicks: Math.max(mined.ticks,collected.ticks) };
}
