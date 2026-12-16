import type { QualifiedBirthPlacement } from '../../src/app/remotes/startup/hauling-state/world/birth-placement';
import { observeNativeStartupEnergy } from '../../src/app/remotes/startup/energy';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import type { HomeHaulingFrame,HomeHaulingInput,HomeWorldEnvironment,HomeWorldShared } from '../../src/app/remotes/startup/hauling-state/world/model';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import type { SpawnRequest } from '../../src/capabilities/spawning/request';
import type { StatePort } from '../../src/persistence/versioned-state';

export function forecastSpawnPreflight(state: StatePort,spawn: StructureSpawn,refiller: Creep,requests: readonly SpawnRequest[]) {
  const home = spawn.room.name,observed = observeNativeStartupEnergy(state,home,[spawn.id]);
  if (observed.status !== 'observed') throw new Error('Cannot observe preflight structure stock');
  const ids = observed.layout.structures.map(point => point.id);
  const position = movementPosition(refiller.pos),cargo = refiller.store.energy;
  const inventory = (id: string,energy: number,capacity: number) => ({ id,energy,capacity,usedCapacity: energy,freeEnergyCapacity: capacity-energy,
    room: home,active: true,capacityPool: logisticsPool('capacity',id) });
  const input: HomeHaulingInput = { home,observedAt: Game.time,sources: [],claims: { owned: [],external: [] },
    endpoint: { id: spawn.id,energy: spawn.store.energy,capacity: spawn.store.getCapacity(RESOURCE_ENERGY),freeCapacity: spawn.store.getFreeCapacity(RESOURCE_ENERGY) },
    inventories: observed.layout.structures.map(point => inventory(point.id,point.energy,point.capacity)),
    bodies: [{ name: refiller.name,unit: refiller.id,inventory: inventory(refiller.id,cargo,refiller.store.getCapacity()) }],
    workers: [{ name: refiller.name,owner: 'fixture',position,spawning: false,ticksToLive: refiller.ticksToLive ?? null,energy: cargo,
      usedCapacity: cargo,fatigue: refiller.fatigue,body: refiller.body.map(part => ({ type: part.type,hits: part.hits,boost: typeof part.boost === 'string' ? part.boost : null })) }],
  };
  const configure = (): HomeWorldEnvironment => ({ authority: () => undefined,visible: () => true,legal: () => true,terrain: () => 2,
    endpoint: () => undefined,roomPolicy: () => { throw new Error('Preflight forecast requested movement'); } });
  const world = createHomeFinancialForecast(input,configure,{ minimumBatch: 1,requestLifetime: 20 },{
    sources: [],cashStores: ids,refillSources: [refiller.id],cashCarriers: [refiller.id],
    spawning: { room: home,spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set([refiller.name]),unaffordable: 'skip',
      requests: requests.map(request => ({ ...request,readyAt: request.readyAt-Game.time,expiresAt: request.expiresAt-Game.time })),
      cash: { homeEnergy: cargo+observed.layout.structures.reduce((sum,point) => sum+point.energy,0),protectedEnergy: 0,horizon: 10,readyAt: 0,selfHarvestedConstruction: 0,flows: [] },
      funding: { capacity: observed.capacity,initialEnergy: observed.initialEnergy,refills: [],
        energyLayout: { ...observed.layout,regeneration: { eligibleSpawns: observed.layout.structures.filter(point => point.kind === 'spawn').map(point => point.id),otherRoomEnergy: 0 } } } },
  });
  let active: QualifiedBirthPlacement | undefined;
  const frame = (tick: number): HomeHaulingFrame => ({
    tick,operations: [{ kind: 'settle' },...(tick !== input.observedAt+1 ? [] : [{ kind: 'external' as const,id: 'sdk-refill',run(shared: HomeWorldShared) {
      shared.inventory.queue({ id: 'refill',kind: 'transfer',source: refiller.id,target: spawn.id,amount: cargo });
    } }])],outside: { plans: [],states: [],requestedUnits: [],occupants: [{ unit: refiller.id,position },...(active ? [{ unit: active.unit,position: active.position }] : [])] },
    settlementOrder: intents => intents.map(intent => intent.id),postprocessOrder: objects => objects.map(object => object.key),
  });
  const first = world.step(frame),pending = world.checkpoint();
  const resumed = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(pending)),configure);
  const second = world.step(frame),replay = resumed.step(frame),closed = world.checkpoint();
  const activationTick = input.observedAt+first.births[0]!.activeAt;
  for (let tick = input.observedAt+2; tick < activationTick; tick++) world.step(frame);
  const beforeActivation = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  const activation = (tick: number,_births: unknown,activating: readonly QualifiedBirthPlacement[]) => {
    active = activating[0];
    return frame(tick);
  };
  const activated = world.step(activation),activationReplay = beforeActivation.step(activation),born = world.checkpoint();
  if (!active) throw new Error('Preflight forecast did not activate its birth');
  const body = born.physical.bodies.find(item => item.unit === active!.unit)!;
  const store = born.physical.inventory.stores.find(item => item.id === active!.unit)!;
  const afterActivation = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(born)),configure);
  const following = world.step(frame),followingReplay = afterActivation.step(frame);
  return { activation: { tick: activationTick,name: active.name,position: body.position,capacity: store.capacity,carrierEnergy: store.energy,
      sameReplay: JSON.stringify(activated) === JSON.stringify(activationReplay) && JSON.stringify(born) === JSON.stringify(beforeActivation.checkpoint()) &&
        JSON.stringify(following) === JSON.stringify(followingReplay) && JSON.stringify(world.checkpoint()) === JSON.stringify(afterActivation.checkpoint()) },
    births: first.births,afterPayment: balances(pending,ids,refiller.id),afterRefill: balances(closed,ids,refiller.id),
    refillAmount: second.physical.effects.find(effect => effect.id === 'refill')?.amount,
    sameReplay: JSON.stringify(second) === JSON.stringify(replay) && JSON.stringify(closed) === JSON.stringify(resumed.checkpoint()) };
}
type Checkpoint = ReturnType<ReturnType<typeof createHomeFinancialForecast>['checkpoint']>;
function balances(saved: Checkpoint,ids: string[],refiller: string) {
  return { points: ids.map(id => ({ id,energy: saved.physical.inventory.stores.find(store => store.id === id)!.energy })),
    cargo: saved.physical.inventory.stores.find(store => store.id === refiller)!.energy,bank: saved.financial.funding.bank };
}
