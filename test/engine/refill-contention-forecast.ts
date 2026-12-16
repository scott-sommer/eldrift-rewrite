import { observeEnergySupply } from '../../src/adapters/screeps/energy-supply';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import { runForecastLocalRefills } from '../../src/app/remotes/startup/hauling-state/world/local-refill';
import type { HomeHaulingFrame,HomeHaulingInput,HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import { haulingOwner } from '../../src/features/logistics/identity';

export function forecastRefillContention(source: StructureContainer,sinks: StructureExtension[],workers: Creep[]) {
  const home = source.room.name,observedAt = Game.time,owner = haulingOwner(home);
  const supply = observeEnergySupply(source.room,50),sourceEndpoints = supply.sources.filter(item => item.id === source.id),
    sinkEndpoints = supply.sinks.filter(item => sinks.some(sink => sink.id === item.id));
  const structures = sinks.map(sink => ({ id: sink.id,kind: 'extension' as const,energy: sink.store.energy,capacity: sink.store.getCapacity(RESOURCE_ENERGY) }));
  const store = (id: string,energy: number,capacity: number) => ({ id,energy,capacity,usedCapacity: energy,freeEnergyCapacity: capacity-energy,
    capacityPool: logisticsPool('capacity',id),room: home,active: true });
  const input: HomeHaulingInput = { home,observedAt,sources: [],claims: { owned: [],external: [] },
    endpoint: { id: source.id,energy: source.store.energy,capacity: source.store.getCapacity(),freeCapacity: source.store.getFreeCapacity() },
    inventories: [store(source.id,source.store.energy,source.store.getCapacity()),...structures.map(item => store(item.id,item.energy,item.capacity))],
    bodies: workers.map(worker => ({ name: worker.name,unit: worker.id,inventory: store(worker.id,worker.store.energy,worker.store.getCapacity()) })),
    workers: workers.map(worker => ({ name: worker.name,owner,position: movementPosition(worker.pos),energy: worker.store.energy,usedCapacity: worker.store.getUsedCapacity(),
      spawning: false,fatigue: worker.fatigue,ticksToLive: worker.ticksToLive ?? null,
      body: worker.body.map(part => ({ type: part.type,hits: part.hits,boost: typeof part.boost === 'string' ? part.boost : null })) })),
  };
  const configure = (): HomeWorldEnvironment => ({ authority: () => undefined,visible: () => true,legal: () => true,terrain: () => 2,
    endpoint: () => undefined,roomPolicy: () => { throw new Error('Refill contention unexpectedly requested movement'); } });
  const world = createHomeFinancialForecast(input,configure,{ minimumBatch: 1,requestLifetime: 100 },{
    sources: [],cashStores: input.inventories.map(store => store.id),cashCarriers: workers.map(worker => worker.id),refillSources: workers.map(worker => worker.id),
    spawning: { room: home,spawns: [],requests: [],liveNames: new Set(workers.map(worker => worker.name)),unaffordable: 'skip',
      funding: { capacity: 100,initialEnergy: 0,refills: [],energyLayout: { structures,orders: [] } },
      cash: { homeEnergy: 60,protectedEnergy: 0,horizon: 3,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
  });
  const frame = (tick: number): HomeHaulingFrame => ({ tick,operations: [{ kind: 'settle' },{ kind: 'external',id: 'refill-crew',
    run: shared => runForecastLocalRefills(shared,{ home,workers: [...workers].reverse().map(worker => ({ name: worker.name,unit: worker.id })),
      sources: sourceEndpoints,sinks: sinkEndpoints,policy: { owner,lifetime: 100,maximumQuantity: 200,maximumNewRequests: 10 } }) }],
    outside: { plans: [],states: [],requestedUnits: [],occupants: workers.map(worker => ({ unit: worker.id,position: movementPosition(worker.pos) })) },
    settlementOrder: intents => intents.map(intent => intent.id) });
  const row = () => {
    const stock = new Map(world.checkpoint().physical.inventory.stores.map(item => [item.id,item.energy]));
    return [source.id,...workers.map(worker => worker.id),...sinks.map(sink => sink.id)].map(id => stock.get(id));
  };
  const rows = [row()];
  world.step(frame); rows.push(row());
  world.step(frame); rows.push(row());
  const replay = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  const delivery = world.step(frame),repeated = replay.step(frame); rows.push(row());
  world.step(frame); replay.step(frame); rows.push(row());
  const closed = world.checkpoint();
  return { rows,sameReplay: JSON.stringify(delivery) === JSON.stringify(repeated) && JSON.stringify(closed) === JSON.stringify(replay.checkpoint()),
    funding: closed.financial.funding,deliveredEnergy: closed.financial.accounting.state.deliveredEnergy,
    requests: closed.physical.state.find(record => record.key === 'logistics-requests/'+home)?.value.data,
    reservations: closed.physical.state.find(record => record.key === 'quantity-reservations/empire')?.value.data };
}
