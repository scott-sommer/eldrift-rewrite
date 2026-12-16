import { createRequire } from 'node:module';
import { expect,test } from 'vitest';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import { paidHaulingPhysicalFixture } from '../../test/fixtures/paid-hauling-physical';
import { startupDeliveryInput } from '../../test/fixtures/startup-delivery';

const require = createRequire(new URL('./package.json',import.meta.url));
const position = { room: 'W0N1',x: 8,y: 25 };
const structures = [{ id: 'spawn',kind: 'spawn',energy: 20,capacity: 300 },{ id: 'extension',kind: 'extension',energy: 50,capacity: 50 }];

function nativeCash(refill,run) {
  const utils = require('@screeps/engine/src/utils'),constants = require('@screeps/common/lib/constants'),original = utils.getDriver;
  utils.getDriver = () => ({ constants });
  try {
    const charge = require('@screeps/engine/src/processor/intents/spawns/_charge-energy');
    const transfer = require('@screeps/engine/src/processor/intents/creeps/transfer');
    const spawnTick = require('@screeps/engine/src/processor/intents/spawns/tick');
    const roomObjects = Object.fromEntries(structures.map(({ id,kind,energy,capacity },index) => [id,{
      _id: id,type: kind,user: 'self',room: position.room,x: 8+index,y: 25,store: { energy },storeCapacityResource: { energy: capacity },
    }]));
    const { spawn,extension } = roomObjects;
    const refiller = { _id: 'refiller',type: 'creep',user: 'self',x: 8,y: 25,store: { energy: refill },storeCapacity: 300 };
    roomObjects.refiller = refiller;
    const scope = { roomObjects,gameTime: 100,eventLog: [],roomController: { level: 8,user: 'self',x: 10,y: 25 },
      bulk: { update: (object,patch) => Object.assign(object,patch) } };
    const balances = () => [spawn.store.energy,extension.store.energy,refiller.store.energy];
    function settle(tick) {
      scope.gameTime = tick;
      scope.energyAvailable = spawn.store.energy+extension.store.energy;
      spawnTick(spawn,scope);
      return balances();
    }
    expect(charge(spawn,50,['spawn','extension'],scope)).toBe(true);
    const afterBirth = settle(100);
    transfer(refiller,{ id: 'spawn',resourceType: 'energy',amount: refill },scope);
    run(afterBirth,settle(101),scope.eventLog);
  } finally { utils.getDriver = original; }
}

function forecastFixture(refill) {
  const f = paidHaulingPhysicalFixture(1400,input => {
    const store = (id,energy,capacity) => ({ id,energy,capacity,usedCapacity: energy,freeEnergyCapacity: capacity-energy,
      capacityPool: logisticsPool('capacity',id),room: position.room,active: true });
    input.inventories.push(...structures.map(point => store(point.id,point.energy,point.capacity)));
    input.bodies.push({ name: 'refiller',unit: 'refiller',inventory: store('refiller',refill,300) });
    input.workers.push({ name: 'refiller',owner: 'distribution',position,spawning: false,ticksToLive: 150,energy: refill,fatigue: 0,usedCapacity: refill,
      body: Array.from({ length: 6 },() => ({ type: 'carry',hits: 100,boost: null })) });
  });
  const initial = f.world.checkpoint(),spawning = startupDeliveryInput().project.spawning;
  spawning.room = position.room;
  spawning.spawns = [{ id: 'spawn',room: position.room,availableAt: 0 }];
  spawning.requests = [{ ...spawning.requests[0],room: position.room,body: ['move'] }];
  spawning.cash = { ...spawning.cash,homeEnergy: 70+refill,selfHarvestedConstruction: 0,flows: [] };
  spawning.funding = { capacity: 350,initialEnergy: 70,refills: [],energyLayout: {
    structures,orders: [{ spawn: 'spawn',structures: ['spawn','extension'] }],regeneration: { eligibleSpawns: ['spawn'],otherRoomEnergy: 0 },
  } };
  const world = createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ spawning,sources: [],cashStores: ['bank','spawn','extension'],
    cashCarriers: ['refiller'],refillSources: ['refiller'] });
  return { world,configure: f.configure };
}

function frame(refill,tick) {
  const operations = [{ kind: 'settle' }];
  if (tick === 101) operations.push({ kind: 'external',id: 'local-refill',run(shared) {
    shared.inventory.queue({ id: 'refill',kind: 'transfer',source: 'refiller',target: 'spawn',amount: refill });
  } });
  return { tick,operations,outside: { plans: [],states: [],requestedUnits: [],occupants: [{ unit: 'refiller',position }] },
    settlementOrder: intents => intents.map(intent => intent.id) };
}

function compare(world,expected) {
  const { physical,financial } = world.checkpoint();
  const stores = new Map(physical.inventory.stores.map(store => [store.id,store.energy]));
  expect(['spawn','extension','refiller'].map(id => stores.get(id))).toEqual(expected);
  expect(financial.funding.bank).toBe(expected.reduce((sum,energy) => sum+energy,0));
  expect(financial.funding.accessible).toBe(expected[0]+expected[1]);
}

test.each([10,278,279])('joint forecast matches pinned payment, refill and regeneration for %i energy',refill => nativeCash(refill,(afterBirth,afterRefill,events) => {
  const { world,configure } = forecastFixture(refill);
  const first = world.step(tick => frame(refill,tick));
  expect(first.births).toMatchObject([{ cost: 50,startAt: 0 }]);
  compare(world,afterBirth);
  const restored = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  const refillFrame = tick => frame(refill,tick);
  const second = world.step(refillFrame);
  expect(second.physical.effects.map(effect => effect.amount)).toEqual(events.map(event => event.data.amount));
  compare(world,afterRefill);
  expect(restored.step(refillFrame)).toEqual(second);
  expect(restored.checkpoint()).toEqual(world.checkpoint());
  expect(world.checkpoint().financial.accounting.state).toMatchObject({ birthEnergy: 50,ambientEnergy: refill === 279 ? 1 : 2,deliveredEnergy: 0 });
}));
