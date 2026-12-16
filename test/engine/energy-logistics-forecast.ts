import { createTransitPlan,initialTransitState } from '../../src/capabilities/movement/transit/plan';
import { withinRange } from '../../src/capabilities/movement/path-model';
import type { Position } from '../../src/capabilities/movement/step';
import { observeEnergySupply } from '../../src/adapters/screeps/energy-supply';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import { runForecastLocalRefills } from '../../src/app/remotes/startup/hauling-state/world/local-refill';
import type { HomeHaulingFrame,HomeHaulingInput,HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import { haulingOwner } from '../../src/features/logistics/identity';

export function forecastEnergyLogistics(worker: Creep,source: StructureContainer,sink: StructureExtension) {
  const home = worker.room.name,observedAt = Game.time,position = movementPosition(worker.pos);
  const moving = !worker.pos.inRangeTo(sink,1),frames = moving ? 12 : 4;
  const supply = observeEnergySupply(worker.room,worker.store.getCapacity());
  const sources = supply.sources.filter(item => item.id === source.id),sinks = supply.sinks.filter(item => item.id === sink.id);
  if (sources.length !== 1 || sinks.length !== 1) throw new Error('Missing native refill endpoints');
  const store = (id: string,energy: number,capacity: number) => ({ id,energy,capacity,usedCapacity: energy,freeEnergyCapacity: capacity-energy,
    capacityPool: logisticsPool('capacity',id),room: home,active: true });
  const input: HomeHaulingInput = { home,observedAt,sources: [],claims: { owned: [],external: [] },
    endpoint: { id: source.id,energy: source.store.energy,capacity: source.store.getCapacity(),freeCapacity: source.store.getFreeCapacity() },
    inventories: [store(source.id,source.store.energy,source.store.getCapacity()),store(sink.id,sink.store.energy,sink.store.getCapacity(RESOURCE_ENERGY))],
    bodies: [{ name: worker.name,unit: worker.id,inventory: store(worker.id,worker.store.energy,worker.store.getCapacity()) }],
    workers: [{ name: worker.name,owner: haulingOwner(home),position,energy: worker.store.energy,usedCapacity: worker.store.getUsedCapacity(),
      spawning: false,fatigue: worker.fatigue,ticksToLive: worker.ticksToLive ?? null,
      body: worker.body.map(part => ({ type: part.type,hits: part.hits,boost: typeof part.boost === 'string' ? part.boost : null })) }],
  };
  const configure = (): HomeWorldEnvironment => ({ authority: () => undefined,visible: () => true,legal: () => true,terrain: point => Game.map.getRoomTerrain(point.room).get(point.x,point.y) === TERRAIN_MASK_SWAMP ? 10 : 2,endpoint: () => undefined,
    roomPolicy: () => { throw new Error('Stationary refill dispatched movement'); } });
  const world = createHomeFinancialForecast(input,configure,{ minimumBatch: 1,requestLifetime: 100 },{
    sources: [],cashStores: [source.id,sink.id],cashCarriers: [worker.id],refillSources: [worker.id],
    spawning: { room: home,spawns: [],requests: [],liveNames: new Set([worker.name]),unaffordable: 'skip',
      funding: { capacity: sink.store.getCapacity(RESOURCE_ENERGY),initialEnergy: sink.store.energy,refills: [],
        energyLayout: { structures: [{ id: sink.id,kind: 'extension',energy: sink.store.energy,capacity: sink.store.getCapacity(RESOURCE_ENERGY) }],orders: [] } },
      cash: { homeEnergy: source.store.energy+worker.store.energy+sink.store.energy,protectedEnergy: 0,horizon: frames-1,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
  });
  const step = (current: typeof world) => {
    const saved = current.checkpoint().physical,opening = saved.bodies.find(body => body.unit === worker.id)!;
    const cargo = saved.inventory.stores.find(item => item.id === worker.id)!.energy;
    const destination = cargo ? sinks[0]!.position : sources[0]!.position;
    const plan = refillStep(worker,opening.position,destination,cargo ? position : opening.position,cargo);
    return current.step((tick): HomeHaulingFrame => {
      const requestedUnits: string[] = [];
      return { tick,operations: [{ kind: 'settle' },{ kind: 'external',id: 'local-refill',run: shared => {
        runForecastLocalRefills(shared,{ home,workers: [{ unit: worker.id,name: worker.name }],sources,sinks,
          policy: { owner: haulingOwner(home),lifetime: 100,maximumQuantity: 200,maximumNewRequests: 10 },
          approach() {
            requestedUnits.push(worker.id);
            return { status: 'running' };
          } });
      } }],outside: { plans: [plan],states: [initialTransitState(plan,tick,opening.fatigue)],requestedUnits,occupants: [] },
      settlementOrder: intents => intents.map(intent => intent.id) };
    });
  };
  const stocks = () => {
    const saved = world.checkpoint();
    return [source.id,worker.id,sink.id].map(id => saved.physical.inventory.stores.find(inventory => inventory.id === id)!.energy);
  };
  const positions = () => {
    const body = world.checkpoint().physical.bodies.find(item => item.unit === worker.id)!;
    return { ...body.position,fatigue: body.fatigue };
  };
  const rows = [stocks()],poses = [positions()];
  step(world); rows.push(stocks()); poses.push(positions());
  step(world); rows.push(stocks()); poses.push(positions());
  const replay = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  let sameFrames = true;
  for (let offset = 2; offset < frames; offset++) {
    const result = step(world),repeated = step(replay);
    sameFrames &&= JSON.stringify(result) === JSON.stringify(repeated);
    rows.push(stocks()); poses.push(positions());
  }
  const closed = world.checkpoint();
  return { rows,poses,sameReplay: sameFrames && JSON.stringify(closed) === JSON.stringify(replay.checkpoint()),
    funding: closed.financial.funding,deliveredEnergy: closed.financial.accounting.state.deliveredEnergy,
    queue: closed.physical.state.find(record => record.key === 'logistics-requests/'+home)?.value.data };
}

function refillStep(worker: Creep,origin: Position,destination: Position,routeOrigin: Position,cargo: number) {
  const { path,incomplete } = withinRange(origin,destination,1) ? { path: [],incomplete: false } : PathFinder.search(new RoomPosition(routeOrigin.x,routeOrigin.y,routeOrigin.room),
    { pos: new RoomPosition(destination.x,destination.y,destination.room),range: 1 },{ maxRooms: 1,plainCost: 2,swampCost: 10 });
  if (incomplete) throw new Error('No forecast refill step');
  const points = path.map(movementPosition);
  const cursor = points.findIndex(point => withinRange(origin,point,0));
  // This fixture has exactly one unboosted MOVE and one CARRY.
  const plan = createTransitPlan({ unit: worker.id,order: worker.name,owner: haulingOwner(worker.room.name),priority: 0,weight: cargo ? 1 : 0,recovery: 2,
    origin,path: points.slice(cursor+1,cursor+2) });
  return { ...plan,order: worker.name };
}
