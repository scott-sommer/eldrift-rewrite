import { bodyCost } from '../../../../capabilities/spawning/body';
import { createMatrixSnapshots } from '../../../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import { logisticsPool } from '../../../../capabilities/logistics/request';
import type { EnergyEffect } from '../../../../capabilities/resources/energy-inventory/model';
import type { StartupSpawnInput } from '../../../../capabilities/economy/startup/spawn-model';
import { observeStartupWorker } from '../worker-facts';
import { createHomeFinancialForecast } from '../hauling-state/world/financial-driver';
import { refillPhysicalInput,refillTerrainCost } from './native-ordinary-refill';
import { createRefillStepSearch,ordinaryRefillFrame } from './ordinary-refill-frame';
import type { RefillActor,RefillEndpoints } from './ordinary-refill-frame';
import { quoteOrdinaryRefillTrips } from './ordinary-refill-trips';

/** Preview the finite transaction burst from the first candidate birth. The idle prefix is checked by the caller. */
export function previewIncumbentRefills(spawning: StartupSpawnInput,storage: StructureStorage,spawn: StructureSpawn,creep: Creep,
  idleTicks: number,maximumOps: number,guard: () => boolean) {
  const home = spawn.room.name,epoch = Game.time+idleTicks;
  const matrix = createMatrixSnapshots().prepare([home],{ roadCost: 1,avoidUnits: false }).matrix(home);
  if (!matrix || !guard()) return { status: 'deferred',reason: 'matrix-or-budget' } as const;
  const geometry = { home,source: { id: storage.id,position: movementPosition(storage.pos) },
    destination: { id: spawn.id,position: movementPosition(spawn.pos) } };
  const worker = { ...observeStartupWorker(creep),ticksToLive: creep.ticksToLive!-idleTicks },capacity = creep.store.getCapacity(RESOURCE_ENERGY)!;
  const input = refillPhysicalInput(spawning,home,storage,epoch);
  input.workers = [worker];
  input.bodies = [{ name: creep.name,unit: creep.id,inventory: { id: creep.id,room: home,capacity,active: true,
    energy: 0,usedCapacity: 0,freeEnergyCapacity: capacity,capacityPool: logisticsPool('capacity',creep.id) } }];
  const world = createHomeFinancialForecast(input,() => ({
    authority: () => undefined,visible: room => room === home,legal: movement => matrix.get(movement.to.x,movement.to.y) !== 255,
    terrain: point => refillTerrainCost(point,matrix,spawn.room),endpoint: () => undefined,roomPolicy: () => { throw new Error('Unexpected remote refill actor'); },
  }),{ minimumBatch: 1,requestLifetime: 100 },{
    spawning,sources: [],refillSources: [creep.id],cashCarriers: [creep.id],cashStores: input.inventories.map(store => store.id),
  });
  const refiller = { request: creep.name,unit: creep.id,name: creep.name,position: worker.position };
  return observeTrips(world,geometry,refiller,matrix,maximumOps,spawning,guard);
}

function observeTrips(world: ReturnType<typeof createHomeFinancialForecast>,geometry: RefillEndpoints,refiller: RefillActor,
  matrix: CostMatrix,maximumOps: number,spawning: StartupSpawnInput,guard: () => boolean) {
  const deficit = spawning.requests.reduce((sum,request) => sum+bodyCost(request.body),0)-spawning.funding.initialEnergy;
  const active = [refiller],findStep = createRefillStepSearch(matrix,maximumOps),pending = new Set(spawning.requests.map(request => request.id));
  const effects: EnergyEffect[] = [];
  for (let tick = 0; tick <= spawning.cash.horizon && guard(); tick++) {
    const before = world.snapshot();
    const frame = world.step(absolute => {
      const physical = ordinaryRefillFrame(absolute,before,active,geometry,refiller.request,matrix,maximumOps,findStep);
      // The full spawn is still visible to native logistics on its first payment tick.
      return tick === 0 ? { ...physical,operations: [{ kind: 'settle' }] } : physical;
    });
    for (const birth of frame.births) pending.delete(birth.request);
    if (!pending.size) {
      const trips = quoteOrdinaryRefillTrips(effects,{ unit: refiller.unit,source: geometry.source.id,
        destination: geometry.destination.id,epoch: Game.time },refiller.request,deficit);
      return trips && guard() ? { status: 'ready' as const,trips } : { status: 'deferred' as const,reason: 'pairing:'+effectSummary(effects) };
    }
    effects.push(...frame.physical.effects);
  }
  return { status: 'deferred' as const,reason: 'unpaid:'+pending.size+':'+effectSummary(effects) };
}

function effectSummary(effects: readonly EnergyEffect[]): string {
  return effects.filter(effect => effect.kind === 'withdraw' || effect.kind === 'transfer')
    .map(effect => (effect.kind === 'withdraw' ? 'w' : 'd')+effect.amount).join(',');
}
