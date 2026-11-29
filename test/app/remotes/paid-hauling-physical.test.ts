import { enableHomeExpiry } from '../../fixtures/home-expiry';
import { resumeHomeHaulingWorld } from '../../../src/app/remotes/startup/hauling-state/world/driver';
import { activatePaidCourierRoute } from '../../../src/features/remotes/startup/routes/progress';
import { logisticsPool } from '../../../src/capabilities/logistics/request';
import { expect,test } from 'vitest';
import { paidHaulingPhysicalFixture } from '../../fixtures/paid-hauling-physical';

test('actual task service, shared movement and journaled transfers complete a trip and recruit the next without invented timing or income', () => {
  const f = paidHaulingPhysicalFixture();
  for (let tick = 100; tick <= 112; tick++) f.step();
  expect(f.frames.filter(frame => frame.effects.some(effect => effect.kind === 'transfer')).flatMap(frame => frame.effects.filter(effect => effect.kind === 'transfer').map(effect => [effect.settledAt,effect.amount])))
    .toEqual([[105,32],[112,50]]);
  expect(f.frames.filter(frame => frame.effects.some(effect => effect.kind === 'withdraw')).map(frame => frame.tick)).toEqual([108]);
  expect(f.frames.filter(frame => frame.stage === 'completion').map(frame => [frame.tick,frame.readyAt,frame.x])).toEqual([[105,106,10],[112,113,10]]);
  expect(f.frames.slice(0,5).map(frame => frame.x)).toEqual([14,13,12,11,10]);
  expect(Object.fromEntries(f.inventory.snapshot().map(store => [store.id,store.energy]))).toEqual({ 'native-id': 0,container: 50,bank: 82 });
  expect(f.deliveries.map(row => [row.source,row.request,row.tick,row.issuedAt,row.energy])).toEqual([['source','paid-courier',105,104,32],['source','paid-courier',112,111,50]]);
  expect(f.seed.state.read('logistics-requests/W0N1')).toMatchObject({ data: { records: [
    { cancelled: true,receipts: [{ amount: 32 }] },{ cancelled: true,receipts: [{ amount: 50 }] },
  ] } });
});

test('productive forecasting stops at unrenewed authority and rejects a different generation', () => {
  const expired = paidHaulingPhysicalFixture(130); for (let tick = 100; tick < 130; tick++) expired.step();
  expect(() => expired.step()).toThrow('authority/lifecycle invalidated');
  const renewed = paidHaulingPhysicalFixture(130); renewed.step(); renewed.renew(1400);
  expect(() => renewed.step()).not.toThrow();
  const changed = paidHaulingPhysicalFixture(); changed.reassign(); expect(() => changed.step()).toThrow('authority invalidated');
  const unbounded = paidHaulingPhysicalFixture(); unbounded.renew(Infinity); expect(() => unbounded.step()).toThrow('authority invalidated');
});

test('an explicit lease renewal does not extend an existing request deadline', () => {
  const f = paidHaulingPhysicalFixture(101); f.step(); f.renew(1400);
  const result = f.step();
  expect(result.visits).toMatchObject([{ outcome: { status: 'failed',reason: 'expired' } }]);
  expect(result.deliveries).toEqual([]); expect(result.effects).toEqual([]);
  expect(f.seed.state.read('logistics-requests/W0N1')).toMatchObject({ data: { records: [{ request: { expiresAt: 101 } }] } });
});


test('fleet settlement emits a delivery once even when productive work is omitted', () => {
  const f = paidHaulingPhysicalFixture(); for (let tick = 100; tick < 105; tick++) f.step();
  const confirmation = f.step([{ kind: 'settle' }]);
  expect(confirmation.visits).toEqual([]);
  expect(confirmation.deliveries).toMatchObject([{ energy: 32,tick: 105 }]);
  expect(f.step().deliveries).toEqual([]);
});

test('outside operations run at their declared phase and share action ownership', () => {
  const f = paidHaulingPhysicalFixture(),order: string[] = [];
  expect(() => f.step([{ kind: 'external',id: 'before',run: shared => {
    order.push('before'); expect(shared.inventory.observe('native-id')?.energy).toBe(32);
  } },{ kind: 'settle' },{ kind: 'paid',name: 'paid-courier',work: true },{ kind: 'external',id: 'after',run: shared => {
    order.push('after'); expect(shared.arbiter.claim('paid-courier','outside-owner')).toBe(true);
  } }])).toThrow('action ownership invalidated');
  // Movement is flushed after all actor operations; a conflicting outside owner invalidates that flush.
  expect(() => f.world.snapshot()).toThrow('Cannot resume failed home world');
  expect(order).toEqual(['before','after']);
});


test('outside capacity claims are shared with paid task execution and can be released on the next frame', () => {
  const f = paidHaulingPhysicalFixture();
  const first = f.step([{ kind: 'external',id: 'resident-booking',run: shared => {
    expect(shared.quantities.reserve({ id: 'resident',owner: 'resident',holder: 'resident',scope: 'resident',expiresAt: 110,
      allocations: [{ pool: logisticsPool('capacity','bank'),amount: 100 }] },{ [logisticsPool('capacity','bank')]: 100 },100)).toBe(true);
  } },{ kind: 'settle' },{ kind: 'paid',name: 'paid-courier',work: true }]);
  expect(first.transit.states[0]!.position.x).toBe(14);
  const second = f.step([{ kind: 'settle' },{ kind: 'external',id: 'release',run: shared => { shared.quantities.releaseScope('resident'); } },{ kind: 'paid',name: 'paid-courier',work: true }]);
  expect(second.transit.states[0]!.position.x).toBe(13);
});

test('qualified spawning courier activates on its recorded exit and survives checkpoint restore',() => {
  const f = paidHaulingPhysicalFixture(1400,input => {
    const courier = input.sources[0]!.couriers[0]!,program = courier.route!.program;
    const worker = input.workers[0]!,store = input.bodies[0]!.inventory;
    worker.spawning = true; worker.ticksToLive = null; worker.energy = 0; worker.usedCapacity = 0;
    worker.position = input.sources[0]!.plan.spawn.position;
    store.active = false; store.energy = 0; store.usedCapacity = 0; store.freeEnergyCapacity = store.capacity;
    Object.assign(courier.paid,{ activeAt: 102,retireAt: 104,expiresAt: 105 });
    Object.assign(program,{ activeAt: 102,retireAt: 104,expiresAt: 105 });
    enableHomeExpiry(input);
    input.bodies[0]!.expiry!.salvageEnergy = 7;
    program.opening.plan = { ...program.opening.plan,origin: input.sources[0]!.plan.spawn.exit,path: [{ ...program.loaded.origin,x: 11 },program.loaded.origin] };
    Object.assign(program.opening,{ spawning: true,phase: 'collect',energy: 0,readyAt: 102 });
    Object.assign(courier.opening.observed,{ stage: 'spawning',energy: 0,position: worker.position,activeAt: 102,retireAt: 104,expiresAt: 105 });
    delete courier.opening.observed.task;
    courier.opening.continuation = { stage: 'spawning',readyAt: 102,requestRemaining: null };
    courier.route = activatePaidCourierRoute(program);
  });
  expect(f.step().openings[0]?.observed.stage).toBe('spawning');
  expect(f.step().openings[0]?.observed.stage).toBe('spawning');
  const before = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),f.configure);
  const frame = { tick: 102,operations: [{ kind: 'settle' as const }],outside: { plans: [],states: [],requestedUnits: [],occupants: [] },
    settlementOrder: (intents: readonly { id: string }[]) => intents.map(intent => intent.id),
    postprocessOrder: (objects: readonly { key: string }[]) => objects.map(object => object.key) };
  const blocked = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),f.configure);
  const exit = f.world.checkpoint().input.sources[0]!.plan.spawn.exit;
  expect(() => blocked.step({ ...frame,outside: { ...frame.outside,occupants: [{ unit: 'blocking-creep',position: exit }] } }))
    .toThrow('spawn exit occupied');
  const activated = f.world.step(frame);
  expect(activated.openings[0]?.observed).toMatchObject({ stage: 'idle',position: { x: 10,y: 25 } });
  expect(before.step(frame)).toEqual(activated);
  const after = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),f.configure);
  expect(after.checkpoint()).toEqual(f.world.checkpoint());
  expect(after.snapshot().inventories.find(store => store.id === 'native-id')?.active).toBe(true);
  for (const tick of [103,104,105]) expect(after.step({ ...frame,tick })).toEqual(f.world.step({ ...frame,tick }));
  expect(after.snapshot().inventories.some(store => store.id === 'native-id')).toBe(false);
  expect(after.checkpoint().inventory.ecology?.tombstones).toMatchObject([{ body: 'native-id',position: { x: 10,y: 25 },createdAt: 105,energy: 7 }]);
  expect(after.checkpoint()).toEqual(f.world.checkpoint());
});
