import { enableHomeExpiry } from '../../fixtures/home-expiry';
import type { HomeWorldShared } from '../../../src/app/remotes/startup/hauling-state/world/model';
import { logisticsPool } from '../../../src/capabilities/logistics/request';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../../src/app/remotes/startup/hauling-state/world/financial-driver';
import { createStartupSpawnTimeline } from '../../../src/capabilities/economy/startup/spawn-timeline';
import { startupDeliveryInput } from '../../fixtures/startup-delivery';
import { homeStartupCashReceipts } from '../../../src/app/remotes/startup/hauling-state/world/cash-receipts';
import { paidHaulingPhysicalFixture } from '../../fixtures/paid-hauling-physical';
import { remoteTransportTasks } from '../../../src/app/remotes/transport-tasks';
import { haulingDefinitions } from '../../../src/app/remotes/startup/hauling-state/opening';
import { expect,test } from 'vitest';
import { paidCourierBankingFixture } from '../../fixtures/paid-courier-banking';
import { resumeHomeHaulingWorld } from '../../../src/app/remotes/startup/hauling-state/world/driver';

test('scheduled courier control banks cargo after productive cutoff with exact JSON continuation',() => {
  const f = paidCourierBankingFixture();
  const first = f.frame(100);
  f.world.step({ ...first,operations: [first.operations[0]!,{ kind: 'external',id: 'cancel-original',run: shared => {
    const tasks = remoteTransportTasks(shared.state,haulingDefinitions,'W0N1'),head = tasks.head('paid-courier');
    if (head) tasks.cancel('paid-courier',head);
  } },...first.operations.slice(1)] });
  for (let tick = 101; tick <= 102; tick++) f.world.step(f.frame(tick));
  const fresh = paidCourierBankingFixture(),resumed = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),fresh.configure);
  const receipts = [];
  for (let tick = 103; tick <= 110; tick++) {
    const frame = f.frame(tick),other = fresh.frame(tick);
    if (tick === 103) for (const value of [frame,other]) value.operations = value.operations.map(operation => operation.kind === 'paid' ? { ...operation,work: false } : operation);
    const result = f.world.step(frame); expect(resumed.step(other)).toEqual(result); receipts.push(...result.deliveries);
  }
  expect(receipts).toMatchObject([{ energy: 32 }]); expect(receipts).toHaveLength(1);
  expect(f.world.snapshot().inventories.find(store => store.id === 'bank')!.energy).toBe(32);
  expect(f.world.snapshot().inventories.find(store => store.id === 'native-id')!.energy).toBe(0);
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('partial courier banking selects an actual alternate sink and recovery path without collecting another productive batch',() => {
  const f = paidCourierBankingFixture({ capacity: 16 }),receipts = [];
  for (let tick = 100; tick <= 113; tick++) receipts.push(...f.world.step(f.frame(tick)).deliveries);
  expect(receipts.map(receipt => receipt.energy)).toEqual([16,16]);
  const stores = f.world.snapshot().inventories;
  expect(Object.fromEntries(stores.map(store => [store.id,store.energy]))).toMatchObject({ bank: 16,spare: 16,'native-id': 0,container: 100 });
  expect(f.shared.state.read('tasks/paid-courier')).toMatchObject({ data: { queue: [] } });
  expect(f.shared.quantities.list(114)).toEqual([]);
});

test('a final recovery deposit confirms after natural expiry, prunes the recovery route and archives once',() => {
  const f = paidCourierBankingFixture({ life: 6 });
  for (let tick = 100; tick <= 105; tick++) f.world.step(f.frame(tick));
  const checkpoint = JSON.parse(JSON.stringify(f.world.checkpoint()));
  expect(checkpoint.movement.routes).toEqual([]); expect(checkpoint.movement.retirements).toBeUndefined();
  const fresh = paidCourierBankingFixture({ life: 6 }),resumed = resumeHomeHaulingWorld(checkpoint,fresh.configure);
  const confirmed = f.world.step(f.frame(106)); expect(resumed.step(fresh.frame(106))).toEqual(confirmed);
  expect(confirmed.deliveries).toMatchObject([{ energy: 32 }]); expect(confirmed.deliveries).toHaveLength(1);
  expect(f.shared.state.read('logistics-retired/empire')).toMatchObject({ data: { entries: [{ unit: 'native-id',journal: { acknowledged: true,result: { status: 'observed',amount: 32 } } }] } });
  expect(f.world.step(f.frame(107)).deliveries).toEqual([]); expect(resumed.step(fresh.frame(107)).deliveries).toEqual([]);
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('whole home opens with a recovery-only courier and banks cargo through the shared frame',() => {
  const f = paidCourierBankingFixture({ initialRecovery: true });
  const resumed = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),f.configure);
  const deliveries = [];
  for (let tick = 100; tick <= 112; tick++) {
    const result = f.world.step(f.frame(tick));
    expect(resumed.step(f.frame(tick))).toEqual(result);
    deliveries.push(...result.deliveries);
  }
  expect(deliveries.map(receipt => receipt.energy)).toEqual([32]);
  expect(f.world.snapshot().inventories.find(store => store.id === 'container')!.energy).toBe(100);
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('a configured recovery search retries incomplete paths without issuing partial moves',() => {
  const f = paidCourierBankingFixture({ initialRecovery: true,searchPath: true });
  const deliveries = [];
  for (let tick = 100; tick <= 114; tick++) {
    const result = f.world.step(f.frame(tick));
    if (tick < 102) expect(result.transit.resolution.accepted).toEqual([]);
    deliveries.push(...result.deliveries);
  }
  expect(deliveries.map(receipt => receipt.energy)).toEqual([32]);
});

test('only newly confirmed productive delivery to the selected endpoint becomes project cash',() => {
  const productive = paidHaulingPhysicalFixture();
  for (let tick = 100; tick < 105; tick++) productive.step();
  const frame = productive.step();
  const scope = { epoch: 100,endpoint: 'bank',sources: new Set(['source']) };
  expect(frame.deliveries).toMatchObject([{ kind: 'productive',sink: 'bank',energy: 32 }]);
  const receipts = homeStartupCashReceipts(frame,scope);
  expect(receipts).toMatchObject([{ tick: 5,energy: 32 }]);
  const input = startupDeliveryInput().project.spawning;
  input.requests = []; input.cash.flows = [];
  const timeline = createStartupSpawnTimeline(input);
  for (let tick = 0; tick <= input.cash.horizon; tick++) {
    timeline.begin(tick);
    timeline.finish(tick === 5 ? receipts : []);
  }
  expect(timeline.result().cash).toMatchObject({ deliveredEnergy: 32,firstDeliveryAt: 5 });
  expect(homeStartupCashReceipts(frame,{ ...scope,endpoint: 'spare' })).toEqual([]);
  expect(() => homeStartupCashReceipts({ ...frame,deliveries: [...frame.deliveries,...frame.deliveries] },scope)).toThrow('Duplicate');
  const recovery = paidCourierBankingFixture({ initialRecovery: true });
  const delivered = [];
  for (let tick = 100; tick <= 112; tick++) {
    const result = recovery.world.step(recovery.frame(tick));
    expect(homeStartupCashReceipts(result,scope)).toEqual([]);
    delivered.push(...result.deliveries);
  }
  expect(delivered).toMatchObject([{ kind: 'recovery',sink: 'bank',energy: 32 }]);
});

test('joint forecast advances physical and cash clocks together across checkpoint restore',() => {
  const f = paidHaulingPhysicalFixture(),initial = f.world.checkpoint();
  const spawning = startupDeliveryInput().project.spawning;
  spawning.requests = []; spawning.cash.flows = []; spawning.cash.homeEnergy = 0; spawning.funding.initialEnergy = 0;
  const joint = createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ spawning,sources: ['source'],cashStores: ['bank'] });
  const frame = (tick: number) => ({ tick,operations: [{ kind: 'settle' as const },{ kind: 'paid' as const,name: 'paid-courier',work: true }],
    outside: { plans: [],states: [],requestedUnits: [],occupants: [] },settlementOrder: (intents: readonly { id: string }[]) => intents.map(intent => intent.id) });
  for (let tick = 0; tick < 5; tick++) expect(joint.step(frame).receipts).toEqual([]);
  const saved = JSON.parse(JSON.stringify(joint.checkpoint()));
  const wrongClock = structuredClone(saved); wrongClock.financial.tick--;
  expect(() => resumeHomeFinancialForecast(wrongClock,f.configure)).toThrow();
  const restored = resumeHomeFinancialForecast(saved,f.configure);
  const settlement = joint.step(frame);
  expect(restored.step(frame)).toEqual(settlement);
  expect(settlement.receipts).toMatchObject([{ tick: 5,energy: 32 }]);
  expect(restored.checkpoint()).toEqual(joint.checkpoint());
  expect(() => joint.step(tick => {
    const current = frame(tick);
    return { ...current,operations: [...current.operations,{ kind: 'external' as const,id: 'untracked-debit',run(shared: HomeWorldShared) {
      shared.inventory.queue({ id: 'leak',kind: 'transfer',source: 'bank',target: 'container',amount: 1 });
    } }] };
  })).toThrow('Closed cash differs');
});

test('joint spawn admission debits before dispatch and posts a physical refill before passive regeneration',() => {
  const f = paidHaulingPhysicalFixture(),initial = f.world.checkpoint();
  const spawning = startupDeliveryInput().project.spawning;
  spawning.requests = [{ ...spawning.requests[0]!,body: ['move'] }];
  spawning.funding = { capacity: 350,initialEnergy: 70,refills: [],energyLayout: {
    regeneration: { eligibleSpawns: ['spawn'],otherRoomEnergy: 0 },
    structures: [{ id: 'spawn',kind: 'spawn',energy: 20,capacity: 300 },{ id: 'extension',kind: 'extension',energy: 50,capacity: 50 }],
    orders: [{ spawn: 'spawn',structures: ['spawn','extension'] }],
  } };
  const bank = initial.input.inventories.find(store => store.id === 'bank')!;
  bank.energy = 40; bank.usedCapacity = 40; bank.freeEnergyCapacity = 60;
  initial.input.endpoint.energy = 40; initial.input.endpoint.freeCapacity = 60;
  initial.input.inventories.push(...spawning.funding.energyLayout!.structures.map(point => ({
    ...bank,id: point.id,capacityPool: logisticsPool('capacity',point.id),capacity: point.capacity,energy: point.energy,
    usedCapacity: point.energy,freeEnergyCapacity: point.capacity-point.energy,
  })));
  const position = { room: 'W0N1',x: 8,y: 25 };
  initial.input.workers.push({ ...initial.input.workers[0]!,name: 'local-refiller',owner: 'distribution',position,energy: 0,usedCapacity: 0 });
  initial.input.bodies.push({ name: 'local-refiller',unit: 'refiller',inventory: {
    id: 'refiller',capacityPool: logisticsPool('capacity','refiller'),room: 'W0N1',active: true,energy: 0,capacity: 50,usedCapacity: 0,freeEnergyCapacity: 50,
  } });
  const options = { spawning,sources: ['source'],refillSources: ['refiller'],cashCarriers: ['refiller'],cashStores: ['bank','spawn','extension'] };
  expect(() => createHomeFinancialForecast(initial.input,f.configure,initial.policy,options)).toThrow('Opening cash differs');
  spawning.cash.homeEnergy = 110;
  expect(() => createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ ...options,cashStores: ['bank','native-id'] })).toThrow('Invalid opening cash stores');
  expect(() => createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ ...options,cashCarriers: ['native-id'] })).toThrow('Invalid cash carrier');
  const joint = createHomeFinancialForecast(initial.input,f.configure,initial.policy,options);
  const frame = (tick: number) => ({ tick,operations: [{ kind: 'settle' as const },{ kind: 'external' as const,id: 'check-spawn-stock',run(shared: HomeWorldShared) {
    expect(shared.inventory.observe('spawn')?.energy).toBe(tick === 100 ? 0 : 1);
    expect(shared.inventory.observe('extension')?.energy).toBe(20);
    if (tick === 100) shared.inventory.queue({ id: 'local-pickup',kind: 'withdraw',source: 'bank',target: 'refiller',amount: 10 });
    else shared.inventory.queue({ id: 'local-refill',kind: 'transfer',source: 'refiller',target: 'spawn',amount: 10 });
  } }],outside: { plans: [],states: [],requestedUnits: [],occupants: [{ unit: 'refiller',position }] },
    settlementOrder: (intents: readonly { id: string }[]) => intents.map(intent => intent.id) });
  expect(joint.step(frame).births).toMatchObject([{ cost: 50 }]);
  expect(joint.checkpoint().physical.inventory.stores.find(point => point.id === 'spawn')).toMatchObject({ energy: 1,usedCapacity: 1,freeEnergyCapacity: 299 });
  expect(joint.checkpoint().financial.energy?.points.find(point => point.id === 'spawn')?.energy).toBe(1);
  expect(joint.checkpoint().physical.inventory.stores.find(point => point.id === 'bank')?.energy).toBe(30);
  expect(joint.checkpoint().financial.funding).toMatchObject({ bank: 61,accessible: 21,refilledEnergy: 0 });
  const restored = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(joint.checkpoint())),f.configure);
  expect(restored.step(frame)).toEqual(joint.step(frame));
  expect(restored.checkpoint()).toEqual(joint.checkpoint());
  expect(restored.checkpoint().financial.funding).toMatchObject({ bank: 62,accessible: 32,refilledEnergy: 10 });
  expect(restored.checkpoint().physical.inventory.stores.find(store => store.id === 'refiller')?.energy).toBe(0);
});

test('joint spawn admission waits through native maintenance and charges once after it clears',() => {
  const f = paidCourierBankingFixture({ pauseAt: 100,initialRecovery: true });
  const initial = f.world.checkpoint(),spawning = startupDeliveryInput().project.spawning;
  spawning.cash.horizon = 1600;
  spawning.room = 'W0N1'; spawning.spawns = [{ id: 'spawn',room: 'W0N1',availableAt: 0 }];
  spawning.requests = [{ ...spawning.requests[0]!,room: 'W0N1',body: ['carry'],placement: { spawn: 'spawn',exit: { room: 'W0N1',x: 10,y: 25 } } }];
  spawning.funding = { capacity: 300,initialEnergy: 50,refills: [],energyLayout: {
    structures: [{ id: 'spawn',kind: 'spawn',energy: 50,capacity: 300 }],
    orders: [{ spawn: 'spawn',structures: ['spawn'] }],
  } };
  initial.input.inventories.push({ id: 'spawn',capacityPool: logisticsPool('capacity','spawn'),room: 'W0N1',
    active: true,capacity: 300,energy: 50,usedCapacity: 50,freeEnergyCapacity: 250 });
  const birthFrame = (tick: number) => ({ ...f.frame(tick),postprocessOrder: (objects: readonly { key: string }[]) => objects.map(object => object.key) });
  const joint = createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ spawning,sources: [] });
  const paused = joint.step(f.frame);
  expect(paused.physical.lifecycle?.admitted).toBe(false);
  expect(paused.births).toEqual([]);
  expect(joint.checkpoint().physical.inventory.stores.find(store => store.id === 'spawn')?.energy).toBe(50);
  const resumed = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(joint.checkpoint())),f.configure);
  const active = joint.step(f.frame);
  expect(active.physical.lifecycle?.admitted).toBe(true);
  expect(active.births).toMatchObject([{ cost: 50,startAt: 1 }]);
  expect(resumed.step(f.frame)).toEqual(active);
  expect(joint.checkpoint().physical.inventory.stores.find(store => store.id === 'spawn')?.energy).toBe(0);
  for (let tick = 102; tick < 104; tick++) joint.step(f.frame);
  const saved = JSON.parse(JSON.stringify(joint.checkpoint()));
  const blocking = resumeHomeFinancialForecast(saved,f.configure);
  expect(() => blocking.step((tick,_births,activating) => {
    const frame = birthFrame(tick);
    return { ...frame,outside: { ...frame.outside,occupants: [{ unit: 'blocker',position: activating[0]!.position }] } };
  })).toThrow('birth exit occupied');
  const activation = resumeHomeFinancialForecast(saved,f.configure);
  const observed: unknown[] = [];
  for (const driver of [joint,activation]) driver.step((tick,_births,bodies) => {
    observed.push(bodies);
    const frame = birthFrame(tick),body = bodies[0]!;
    return { ...frame,operations: [...frame.operations,{ kind: 'external' as const,id: 'load-born',run(shared: HomeWorldShared) {
      expect(shared.inventory.observe(body.unit)).toMatchObject({ energy: 0,capacity: 50 });
      shared.inventory.queue({ id: 'birth-load',kind: 'withdraw',source: 'container',target: body.unit,amount: 10 });
    } }] };
  });
  expect(observed[0]).toMatchObject([{ unit: expect.stringMatching(/^forecast:/),activeAt: 104,expiresAt: 1603,position: { x: 10,y: 25 } }]);
  expect(observed[1]).toEqual(observed[0]);
  expect(activation.checkpoint()).toEqual(joint.checkpoint());
  const savedActive = JSON.parse(JSON.stringify(joint.checkpoint()));
  const continued = resumeHomeFinancialForecast(savedActive,f.configure);
  const born = continued.checkpoint().physical.inventory.stores.find(store => store.id.startsWith('forecast:'))!;
  expect(born).toMatchObject({ capacity: 50,energy: 10 });
  expect(continued.checkpoint().physical.bodies).toContainEqual({
    unit: born.id,position: { room: 'W0N1',x: 10,y: 25 },fatigue: 0,spawning: false,
  });
  const omitted = resumeHomeFinancialForecast(savedActive,f.configure);
  expect(() => omitted.step(f.frame)).toThrow('Missing or changed outside world body');
  const next = (tick: number) => {
    const frame = birthFrame(tick);
    return { ...frame,outside: { ...frame.outside,occupants: [{ unit: born.id,position: { room: 'W0N1',x: 10,y: 25 } }] } };
  };
  expect(continued.step(next)).toEqual(joint.step(next));
  expect(continued.checkpoint()).toEqual(joint.checkpoint());
  const lifetimeFrame = (tick: number) => {
    const frame = next(tick);
    return { ...frame,operations: frame.operations.filter(operation => operation.kind === 'settle') };
  };
  for (let tick = 106; tick < 1603; tick++) joint.step(lifetimeFrame);
  const expired = joint.checkpoint();
  expect(expired.physical.bodies.some(body => body.unit === born.id)).toBe(false);
  expect(expired.physical.inventory.stores.some(store => store.id === born.id)).toBe(false);
  expect(expired.physical.inventory.ecology?.tombstones).toContainEqual(expect.objectContaining({ body: born.id,createdAt: 1603,energy: 10 }));
  const restoredExpired = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(expired)),f.configure);
  expect(restoredExpired.checkpoint()).toEqual(expired);
});

test.each([
  { capacity: 0,scoped: false,loss: 10 },
  { capacity: 6,scoped: false,loss: 10 },
  { capacity: 6,scoped: true,loss: 4 },
  { capacity: 10,scoped: true,loss: 0 },
  { capacity: 13,scoped: true,loss: 0 },
  { capacity: 13,scoped: true,loss: 10,decay: 'after' },
  { capacity: 13,scoped: true,loss: 10,decay: 'before' },
])('cash carrier expiry with $capacity interception and scoped=$scoped books $loss',({ capacity,scoped,loss,decay }) => {
  const position = { room: 'W0N1',x: 8,y: 25 };
  const f = paidHaulingPhysicalFixture(1400,input => {
    input.workers.push({ ...input.workers[0]!,name: 'local-refiller',owner: 'distribution',position,energy: 10,usedCapacity: 10,ticksToLive: 1 });
    input.bodies.push({ name: 'local-refiller',unit: 'refiller',inventory: { id: 'refiller',capacityPool: logisticsPool('capacity','refiller'),
      room: 'W0N1',active: true,energy: 10,capacity: 50,usedCapacity: 10,freeEnergyCapacity: 40 } });
    enableHomeExpiry(input);
    input.bodies[1]!.expiry!.salvageEnergy = 7;
    if (capacity) {
      input.ecology!.containers.push({ id: 'intercept',position,...(decay ? { decay: { remaining: 1,interval: 99,amount: 5000 } } : {}) });
      if (decay) input.ecology!.structures = [{ id: 'intercept',position,hits: 5000,hitsMax: 250000,repairable: true }];
      input.inventories.push({ id: 'intercept',capacityPool: logisticsPool('capacity','intercept'),room: 'W0N1',
        active: true,energy: decay ? 2 : 0,capacity,usedCapacity: decay ? 2 : 0,freeEnergyCapacity: capacity-(decay ? 2 : 0) });
    }
  });
  const initial = f.world.checkpoint(),spawning = startupDeliveryInput().project.spawning;
  spawning.requests = []; spawning.cash.flows = []; spawning.cash.homeEnergy = decay ? 12 : 10; spawning.funding.initialEnergy = 0;
  const joint = createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ spawning,sources: ['source'],cashStores: scoped ? ['bank','intercept'] : ['bank'],cashCarriers: ['refiller'] });
  const frame = (tick: number) => ({ tick,operations: [{ kind: 'settle' as const }],outside: {
    plans: [],states: [],requestedUnits: [],occupants: tick === 100 ? [{ unit: 'refiller',position }] : [],
  },settlementOrder: (intents: readonly { id: string }[]) => intents.map(intent => intent.id),
  postprocessOrder: (objects: readonly { key: string }[]) => (decay === 'before' ? [...objects].reverse() : objects).map(object => object.key) });
  const first = joint.step(frame);
  expect(first.flows).toMatchObject(decay ? [{ kind: 'upkeep',energy: 2 },{ kind: 'upkeep',energy: loss }] : loss ? [{ kind: 'upkeep',energy: loss }] : []);
  if (decay) expect(first.physical.spills).toEqual([{ id: 'intercept',energy: decay === 'after' ? 13 : 2 }]);
  const saved = joint.checkpoint();
  const salvage = scoped && !decay ? Math.max(0,capacity-10) : 0;
  expect(saved.financial.funding.bank).toBe(10-loss+salvage);
  expect(saved.financial.accounting.state).toMatchObject({ deliveredEnergy: 0,firstDeliveryAt: null,homeCashSurplus: 0-loss-(decay ? 2 : 0) });
  expect(saved.financial.accounting.state.salvageEnergy ?? 0).toBe(salvage);
  expect(saved.physical.inventory.ecology?.tombstones).toMatchObject([{ body: 'refiller',energy: decay === 'before' ? 17 : decay === 'after' ? 6 : 17-capacity }]);
  const restored = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(saved)),f.configure);
  expect(restored.step(frame)).toEqual(joint.step(frame));
  expect(restored.checkpoint()).toEqual(joint.checkpoint());
  if (capacity !== 6 || !scoped) return;
  const decayFrame = (tick: number) => {
    const base = frame(tick);
    return { ...base,operations: [...base.operations,{ kind: 'external' as const,id: 'clear-intercept',run(shared: HomeWorldShared) {
      if (tick === 102) shared.inventory.queue({ id: 'clear-captured',kind: 'transfer',source: 'intercept',target: 'bank',amount: 6 });
    } }] };
  };
  for (let tick = 102; tick < 110; tick++) expect(restored.step(decayFrame)).toEqual(joint.step(decayFrame));
  const afterDecay = joint.checkpoint();
  expect(afterDecay.financial.funding.bank).toBe(12);
  expect(afterDecay.financial.accounting.state).toMatchObject({ salvageEnergy: 6,deliveredEnergy: 0,upkeepEnergy: 4 });
  expect(resumeHomeFinancialForecast(JSON.parse(JSON.stringify(afterDecay)),f.configure).checkpoint()).toEqual(afterDecay);
});

test.each([104,105,106])('scoped endpoint spill on frame %i credits only previously banked receipts',decayTick => {
  const f = paidHaulingPhysicalFixture(1400,input => {
    const position = input.sources[0]!.plan.endpoint.position;
    input.ecology = { sources: [],ground: [],decayDivisor: 1000,
      containers: [{ id: 'bank',position,decay: { remaining: decayTick-99,interval: 99,amount: 5000 } }],
      structures: [{ id: 'bank',position,hits: 5000,hitsMax: 250000,repairable: true }] };
  });
  const initial = f.world.checkpoint(),spawning = startupDeliveryInput().project.spawning;
  spawning.requests = []; spawning.cash.flows = []; spawning.cash.homeEnergy = 0; spawning.funding.initialEnergy = 0;
  const joint = createHomeFinancialForecast(initial.input,f.configure,initial.policy,{ spawning,sources: ['source'],cashStores: ['bank'] });
  const frame = (tick: number) => ({ tick,operations: [{ kind: 'settle' as const },{ kind: 'paid' as const,name: 'paid-courier',work: true }],
    outside: { plans: [],states: [],requestedUnits: [],occupants: [] },
    settlementOrder: (items: readonly { id: string }[]) => items.map(item => item.id),
    postprocessOrder: (items: readonly { key: string }[]) => items.map(item => item.key) });
  for (let tick = 100; tick < decayTick; tick++) joint.step(frame);
  expect(joint.step(frame).physical.spills).toEqual([{ id: 'bank',energy: 32 }]);
  const saved = joint.checkpoint(),restored = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(saved)),f.configure);
  const next = joint.step(frame);
  expect(restored.step(frame)).toEqual(next);
  if (decayTick === 104) expect(next.physical.deliveries).toMatchObject([{ energy: 32 }]);
  expect(next.receipts).toEqual([]);
  expect(restored.checkpoint()).toEqual(joint.checkpoint());
  expect(saved.financial.funding.bank).toBe(0);
  expect(saved.financial.accounting.state).toMatchObject({ deliveredEnergy: decayTick === 106 ? 32 : 0,upkeepEnergy: decayTick === 106 ? 32 : 0 });
});
