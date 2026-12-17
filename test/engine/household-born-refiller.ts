import type { EnergyEffect } from '../../src/capabilities/resources/energy-inventory/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import type { HomeWorldShared } from '../../src/app/remotes/startup/hauling-state/world/model';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import type { QualifiedBirthPlacement } from '../../src/app/remotes/startup/hauling-state/world/birth-placement';
import type { HomeHaulingFrame,HomeHaulingInput,HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import { createTransitPlan,initialTransitState } from '../../src/capabilities/movement/transit/plan';
import type { Position } from '../../src/capabilities/movement/step';
import type { HouseholdTravelPlan } from '../../src/capabilities/economy/startup/household/travel';
import type { StartupSpawnInput } from '../../src/capabilities/economy/startup/spawn-model';
import { logisticsPool } from '../../src/capabilities/logistics/request';

type World = ReturnType<typeof createHomeFinancialForecast>;
export type RefillSnapshot = ReturnType<World['checkpoint']>;

export type RefillGeometry = Pick<HouseholdTravelPlan,'home' | 'spawn' | 'source' | 'destination'>;
type RefillFrame = (tick: number,before: RefillSnapshot,active: readonly QualifiedBirthPlacement[],delivered: number) => HomeHaulingFrame;

export function forecastBornRefiller(spawning: StartupSpawnInput,plan: HouseholdTravelPlan,storage: StructureStorage,request: string,trips: number) {
  return forecastRefiller(spawning,plan,storage,request,Game.time,storage.store.energy,
    (tick,before,active,delivered) => frame(tick,before,active,plan,request,delivered,trips));
}

export function forecastRefiller(spawning: StartupSpawnInput,plan: RefillGeometry,storage: StructureStorage,request: string,
  observedAt: number,openingStock: number,step: RefillFrame,seed?: (state: StatePort) => void) {
  const home = plan.home;
  const inventory = (id: string,energy: number,capacity: number) => ({ id,energy,capacity,usedCapacity: energy,freeEnergyCapacity: capacity-energy,
    room: home,active: true,capacityPool: logisticsPool('capacity',id) });
  const bank = inventory(storage.id,openingStock,storage.store.getCapacity());
  const input: HomeHaulingInput = { home,observedAt,sources: [],bodies: [],workers: [],claims: { owned: [],external: [] },
    endpoint: { id: bank.id,energy: bank.energy,capacity: bank.capacity,freeCapacity: bank.freeEnergyCapacity },
    inventories: [bank,...spawning.funding.energyLayout!.structures.map(point => inventory(point.id,point.energy,point.capacity))] };
  const configure = ({ state }: HomeWorldShared): HomeWorldEnvironment => {
    if (seed) { seed(state); seed = undefined; }
    return { authority: () => undefined,visible: () => true,legal: () => true,terrain: () => 2,
      endpoint: () => undefined,roomPolicy: () => { throw new Error('Unexpected paid courier'); } };
  };
  let world = createHomeFinancialForecast(input,configure,{ minimumBatch: 1,requestLifetime: 100 },{
    spawning,sources: [],cashStores: input.inventories.map(store => store.id),refillBirths: [request],
  });
  const effects: EnergyEffect[] = [],active: QualifiedBirthPlacement[] = [],rows = [stocks(world.checkpoint(),plan)],deposits: { tick: number; energy: number }[] = [];
  for (let offset = 0; offset <= spawning.cash.horizon; offset++) {
    const before = world.checkpoint();
    if (offset === 10) world = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(before)),configure);
    const result = world.step((tick,_births,activating) => {
      active.push(...activating);
      return step(tick,before,active,deposits.length);
    });
    effects.push(...result.physical.effects);
    for (const effect of result.physical.effects) {
      if (effect.kind === 'transfer' && effect.target === plan.destination.id && effect.amount) deposits.push({ tick: effect.issuedAt,energy: effect.amount });
    }
    rows.push(stocks(world.checkpoint(),plan,active.find(body => body.request === request)?.unit));
  }
  return { rows,deposits,effects,carrier: active.find(body => body.request === request),births: world.result().births };
}

function frame(tick: number,before: RefillSnapshot,active: readonly QualifiedBirthPlacement[],plan: HouseholdTravelPlan,request: string,delivered: number,trips: number): HomeHaulingFrame {
  const carrier = active.find(body => body.request === request);
  const body = before.physical.bodies.find(body => body.unit === carrier?.unit);
  const cargo = before.physical.inventory.stores.find(store => store.id === carrier?.unit)?.energy ?? 0;
  const origin = body?.position ?? carrier?.position;
  const load = cargo > 0;
  const target = load ? plan.destination.deposit : plan.source.pickup;
  const walking = !!origin && delivered < trips && (origin.x !== target.x || origin.y !== target.y);
  const moving = walking && carrier ? { ...createTransitPlan({ unit: carrier.unit,order: carrier.name,owner: 'local',priority: 0,weight: load ? 1 : 0,
    recovery: 2,origin: origin!,path: [nextPoint(origin!,target)] }),order: carrier.name } : undefined;
  return { tick,operations: [{ kind: 'settle' },{ kind: 'external',id: 'fixture-refiller',run(shared) {
    if (!carrier || walking || delivered >= trips) return;
    shared.inventory.queue({ id: 'local-refill:'+tick,kind: load ? 'transfer' : 'withdraw',source: load ? carrier.unit : plan.source.id,
      target: load ? plan.destination.id : carrier.unit,amount: 50 });
  } }],outside: { plans: moving ? [moving] : [],states: moving ? [initialTransitState(moving,tick,body?.fatigue ?? 0)] : [],
    requestedUnits: moving ? [moving.unit] : [],occupants: active.filter(body => body.unit !== moving?.unit)
      .map(body => ({ unit: body.unit,position: before.physical.bodies.find(row => row.unit === body.unit)?.position ?? body.position })) },
    settlementOrder: intents => intents.map(intent => intent.id),postprocessOrder: objects => objects.map(object => object.key) };
}

function nextPoint(origin: Position,target: Position): Position {
  return { room: origin.room,x: origin.x+Math.sign(target.x-origin.x),y: origin.y+Math.sign(target.y-origin.y) };
}
function stocks(saved: RefillSnapshot,plan: RefillGeometry,unit?: string) {
  const energy = (id?: string) => saved.physical.inventory.stores.find(store => store.id === id)?.energy ?? 0;
  return { spawn: energy(plan.spawn.id),storage: energy(plan.source.id),cargo: energy(unit),bank: saved.financial.funding.bank };
}
