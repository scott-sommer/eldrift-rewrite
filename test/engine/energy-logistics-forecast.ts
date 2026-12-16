import { observeEnergySupply } from '../../src/adapters/screeps/energy-supply';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import { runForecastLocalRefill } from '../../src/app/remotes/startup/hauling-state/world/local-refill';
import type { HomeHaulingFrame,HomeHaulingInput,HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import { haulingOwner } from '../../src/features/logistics/identity';

export function forecastEnergyLogistics(worker: Creep,source: StructureContainer,sink: StructureExtension) {
  const home = worker.room.name,observedAt = Game.time,position = movementPosition(worker.pos);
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
  const configure = (): HomeWorldEnvironment => ({ authority: () => undefined,visible: () => true,legal: () => true,terrain: () => 2,endpoint: () => undefined,
    roomPolicy: () => { throw new Error('Stationary refill dispatched movement'); } });
  const world = createHomeFinancialForecast(input,configure,{ minimumBatch: 1,requestLifetime: 100 },{
    sources: [],cashStores: [source.id,sink.id],cashCarriers: [worker.id],refillSources: [worker.id],
    spawning: { room: home,spawns: [],requests: [],liveNames: new Set([worker.name]),unaffordable: 'skip',
      funding: { capacity: sink.store.getCapacity(RESOURCE_ENERGY),initialEnergy: sink.store.energy,refills: [],
        energyLayout: { structures: [{ id: sink.id,kind: 'extension',energy: sink.store.energy,capacity: sink.store.getCapacity(RESOURCE_ENERGY) }],orders: [] } },
      cash: { homeEnergy: source.store.energy+worker.store.energy+sink.store.energy,protectedEnergy: 0,horizon: 3,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
  });
  const frame = (tick: number): HomeHaulingFrame => ({ tick,operations: [{ kind: 'settle' },{ kind: 'external',id: 'local-refill',
    run: shared => { runForecastLocalRefill(shared,{ home,worker: { unit: worker.id,name: worker.name },sources,sinks,
      policy: { owner: haulingOwner(home),lifetime: 100,maximumQuantity: 200,maximumNewRequests: 10 } }); } }],
    outside: { plans: [],states: [],requestedUnits: [],occupants: [{ unit: worker.id,position }] },settlementOrder: intents => intents.map(intent => intent.id) });
  const stocks = () => {
    const saved = world.checkpoint();
    return [source.id,worker.id,sink.id].map(id => saved.physical.inventory.stores.find(inventory => inventory.id === id)!.energy);
  };
  const rows = [stocks()];
  world.step(frame); rows.push(stocks());
  world.step(frame); rows.push(stocks());
  const replay = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  const delivery = world.step(frame),repeated = replay.step(frame); rows.push(stocks());
  world.step(frame); replay.step(frame); rows.push(stocks());
  const closed = world.checkpoint();
  return { rows,sameReplay: JSON.stringify(delivery) === JSON.stringify(repeated) && JSON.stringify(closed) === JSON.stringify(replay.checkpoint()),
    funding: closed.financial.funding,deliveredEnergy: closed.financial.accounting.state.deliveredEnergy,
    queue: closed.physical.state.find(record => record.key === 'logistics-requests/'+home)?.value.data };
}
