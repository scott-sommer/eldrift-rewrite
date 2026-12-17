import { createJointCompilation } from '../../../src/app/remotes/startup/projection/motion/joint-scheduler';
import * as travel from '../../../src/app/remotes/assessment/travel';
import { preparePaidMinerArrival } from '../../../src/app/remotes/startup/projection/motion/miner-arrival';
import { stageContinuationLegs } from '../../../src/app/remotes/startup/projection/motion/continuation-search';
import { createMotionTerrain } from '../../../src/app/remotes/startup/projection/motion/terrain';
import { retainedRecurringLegs } from '../../../src/app/remotes/startup/projection/motion/retained-recurring';
import { observedOpeningBookings } from '../../../src/app/remotes/startup/projection/motion/opening-bookings';
import { taskScope } from '../../../src/persistence/tasks/scope';
import { logisticsPool } from '../../../src/capabilities/logistics/request';
import { remoteFleetOwner } from '../../../src/features/remotes/fleet/identity';
import { createNativeStartupHomeMotionProjection } from '../../../src/app/remotes/startup/projection/motion/home-project';
import { createStartupHomeProject } from '../../../src/capabilities/economy/startup/home/project';
import { bodyCost } from '../../../src/capabilities/spawning/body';
import { paidCourierContinuationInput } from '../../../src/app/remotes/startup/projection/motion/continuation-input';
import { createStartupProject,restoreStartupProject } from '../../../src/capabilities/economy/startup/project';
import type { PaidCourierOpening } from '../../../src/app/remotes/startup/motion-observation/opening-model';
import { createNativeStartupMotionCapture,createNativeStartupMotionProjection } from '../../../src/app/remotes/startup/projection/motion/project';
import type { NativeMotionQuote } from '../../../src/app/remotes/startup/projection/motion/model';
import { afterEach,expect,test,vi } from 'vitest';
import { startupProjectionFixture } from '../../fixtures/native-startup-projection';
import { startupTravelLegs } from '../../../src/features/remotes/startup/travel-plan';
import { movementTransition } from '../../../src/capabilities/movement/transition';
import { plannedMobility } from '../../../src/capabilities/movement/planned-mobility';
import { pathTravelClock } from '../../../src/adapters/screeps/path-travel-clock';
import { compileStartupMotionGeometry } from '../../../src/app/remotes/startup/projection/motion/compile';
import { createNativeStartupMotionGeometry } from '../../../src/app/remotes/startup/projection/motion/native';
import type { Position } from '../../../src/capabilities/movement/step';
const controls = vi.hoisted(() => ({ topology: 'topology',blocked: false }));
vi.mock('../../../src/app/remotes/assessment/matrices',() => ({ prepareRemoteMatrices: () => ({ version: controls.topology,matrix: () => ({ get: () => controls.blocked ? 255 : 0 }) }) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); controls.topology = 'topology'; controls.blocked = false; });
function path(origin: Position,target: Position): Position[] {
  let current = origin; const result: Position[] = [];
  while (current.room !== target.room) {
    current = movementTransition(current,current.room === 'W0N1' ? 3 : 7)!.landing; result.push(current);
  }
  const offsets = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
  while (current.x !== target.x || current.y !== target.y) {
    const dx = Math.sign(target.x-current.x),dy = Math.sign(target.y-current.y);
    const direction = offsets.findIndex(([x,y]) => x === dx && y === dy)+1;
    current = movementTransition(current,direction)!.landing; result.push(current);
  }
  return result;
}
function fixture() {
  const f = startupProjectionFixture();
  const quote: NativeMotionQuote = { ...f.quote,rooms: [f.quote.plan.home,f.quote.plan.room] };
  quote.identity = JSON.stringify([quote.plan,JSON.stringify(['startup-fixed-service-v3','topology'])]);
  quote.legs = startupTravelLegs(quote.plan).map(request => {
    const points = path(request.origin,request.destination);
    return { kind: request.kind,path: points,arrival: request.destination,operations: 1,ticks: pathTravelClock(request.origin,points,plannedMobility(request.body,request.load),() => 2)! };
  });
  vi.stubGlobal('Game',{ ...Game,map: { getRoomTerrain: () => ({ get: () => 0 }) } }); vi.stubGlobal('TERRAIN_MASK_SWAMP',2);
  return { ...f,quote,environment: { topology: 'topology',rate: () => 2 as const } };
}
test('joint compilation expires without running late work and touches each phase once per tick',() => {
  const slice = vi.fn(),detours = vi.fn(function* () { yield; throw new Error('late collection work'); });
  const scheduler = createJointCompilation({ status: 'prepared',observedAt: 10,couriers: [],detours,
    home() { throw new Error('unadmitted home work'); } },5,{ slice });
  expect(scheduler.advance(10,12,() => true)).toEqual({ status: 'pending' });
  const admitted = () => slice.mock.calls.length < 2;
  expect(scheduler.advance(11,12,admitted)).toEqual({ status: 'pending' });
  expect(scheduler.advance(11,12,() => true)).toEqual({ status: 'pending' });
  expect(scheduler.advance(12,12,() => true)).toEqual({ status: 'deferred',reason: 'deadline' });
  expect(slice.mock.calls.map(([sample]) => sample.phase)).toEqual(['paid','collection']);
});
test('native geometry compiles isolated normalized routes, native exit terrain and planned-name ordering',() => {
  const f = fixture(),result = createNativeStartupMotionGeometry(f.state)(f.quote,f.options.births);
  expect(result.status).toBe('ready'); if (result.status !== 'ready') return;
  expect(result.geometry.routes).toHaveLength(1); expect(result.geometry.terrain.length).toBeGreaterThan(0);
  expect(result.geometry.routes[0]!.approach.order).toBe(f.options.births[1]!.request.name);
  const original = f.quote.legs[2]!.path![0]!.x;
  result.geometry.routes[0]!.approach.path[0]!.x = 7;
  expect(f.quote.legs[2]!.path![0]!.x).toBe(original);
});
test('staged native geometry uses the captured quote and terrain after the observation tick',() => {
  const f = fixture(),read = createNativeStartupMotionGeometry(f.state);
  const expected = read(f.quote,f.options.births),prepared = read.prepare(f.quote,f.options.births);
  if (prepared.status !== 'prepared') throw new Error(prepared.reason);
  const stages = prepared.begin(() => true);
  f.quote.legs[0]!.ticks++;
  Game.time++;
  Game.map.getRoomTerrain = () => { throw new Error('unexpected live terrain access'); };
  for (let index = 0; index < f.quote.legs.length; index++) {
    expect(stages.next().done).toBe(false);
    Game.time++;
  }
  expect(stages.next()).toEqual({ done: true,value: expected });
});
test('paid miner searches are prepared on the observation tick and measured when admitted',() => {
  const f = fixture(),worker = { name: 'paid-miner',owner: f.miner.owner,position: { ...f.quote.plan.spawn.position },
    spawning: false,ticksToLive: 1200,energy: 0,fatigue: 3,usedCapacity: 0,body: [{ type: 'move' as const,hits: 100,boost: null }] };
  f.quote.facts.workers.push(worker);
  const measure = vi.fn(() => ({ status: 'complete' as const,ticks: 10,operations: 1,arrival: f.quote.plan.station,path: [] }));
  const prepare = vi.spyOn(travel,'prepareRemoteLeg').mockReturnValue({ status: 'ready',measure });
  const pending = preparePaidMinerArrival(f.state,f.quote,{ names: [worker.name],maximumOps: 100 },() => true);
  expect(prepare).toHaveBeenCalledOnce();
  expect(measure).not.toHaveBeenCalled();
  Game.time++; worker.fatigue = 0;
  const stages = pending(() => true);
  expect(stages.next().done).toBe(false);
  const result = stages.next();
  if (!result.done) throw new Error('Expected one paid approach');
  expect(measure).toHaveBeenCalledOnce();
  expect(result.value(worker)).toBe(12);
});
test('changed topology, missing geometry, mismatched timing and body refuse',() => {
  const f = fixture(),run = () => compileStartupMotionGeometry(f.quote,f.options.births,f.environment,() => true);
  f.environment.topology = 'changed'; expect(run()).toMatchObject({ reason: 'motion-topology' }); f.environment.topology = 'topology';
  f.quote.legs[0]!.ticks++; expect(run()).toMatchObject({ reason: 'motion-clock' }); f.quote.legs[0]!.ticks--;
  f.options.births[1]!.request.body = ['carry','move']; expect(run()).toMatchObject({ reason: 'motion-body' });
  delete f.quote.legs[2]!.path; expect(run()).toMatchObject({ reason: 'motion-path' });
});
test('freshness, live blocked tiles and budget cannot borrow earlier geometry',() => {
  const f = fixture(),read = createNativeStartupMotionGeometry(f.state);
  expect(read(f.quote,f.options.births,() => false)).toMatchObject({ reason: 'budget' });
  controls.blocked = true; expect(read(f.quote,f.options.births)).toMatchObject({ reason: 'motion-path' }); controls.blocked = false;
  Game.time = 2; expect(read(f.quote,f.options.births)).toMatchObject({ reason: 'stale-observation' });
});

test('budget exhaustion inside a measured path returns no partial published geometry',() => {
  const f = fixture(); let calls = 0;
  const result = compileStartupMotionGeometry(f.quote,f.options.births,f.environment,() => ++calls < 3);
  expect(result).toEqual({ status: 'deferred',reason: 'budget' });
  expect(compileStartupMotionGeometry(f.quote,f.options.births,f.environment,() => true).status).toBe('ready');
});

test('private projection binds measured motion and detached occupancy or refuses changed topology',() => {
  const f = fixture(),project = createNativeStartupMotionProjection(f.state);
  for (const birth of f.options.births) {
    const kind = birth.kind === 'miner' ? 'miner-return' : 'courier-loaded';
    birth.retireTicks = f.quote.legs.find(leg => leg.kind === kind)!.ticks+1;
  }
  const blockers = [{ unit: 'other-miner',position: { ...f.quote.plan.collection },startAt: 12,endAt: 15 }];
  const ready = project(f.quote,f.options,blockers);
  expect(ready).toMatchObject({ status: 'ready',quoteIdentity: f.quote.identity,input: { motion: { blockers } } });
  if (ready.status !== 'ready') throw new Error(ready.reason);
  blockers[0]!.position.x++;
  expect(ready.input.motion?.blockers[0]?.position).toEqual(f.quote.plan.collection);
  expect(ready.input.motion?.routes.map(route => route.request)).toEqual([f.options.births[1]!.request.id]);
  controls.topology = 'changed';
  expect(project(f.quote,f.options,blockers)).toEqual({ status: 'deferred',reason: 'motion-topology' });
});

test('native-paid openings join prospective routes and fund only future births',() => {
  const f = fixture(),quote = f.quote;
  quote.facts.station.facts = { status: 'ready',id: 'station',remainingProgress: 0,energy: 4,claimedEnergy: 0,availableEnergy: 4,
    capacity: 2000,hits: 250000,hitsMax: 250000,ticksToDecay: 99 };
  for (const birth of f.options.births) {
    const kind = birth.kind === 'miner' ? 'miner-return' : 'courier-loaded';
    birth.retireTicks = quote.legs.find(leg => leg.kind === kind)!.ticks+1;
  }
  const paid = paidOpening(f,quote);
  const project = createNativeStartupMotionProjection(f.state);
  const projected = project(quote,f.options,[],() => true,[paid]);
  if (projected.status !== 'ready') throw new Error(projected.reason);
  expect(projected.input.initial?.couriers).toEqual([paid.initial]);
  expect(projected.input.project.spawning.cash.openingAssets).toBe(20);
  expect(projected.input.project.spawning.requests.some(birth => birth.name === 'incumbent')).toBe(false);
  const physical = createStartupProject(projected.input);
  physical.advance(2);
  const closed = physical.checkpoint(),restored = restoreStartupProject(projected.input,JSON.parse(JSON.stringify(closed)));
  expect(closed.format).toBe(10);
  expect(closed.settled).toMatchObject([{ request: 'incumbent',energy: 16 }]);
  physical.advance(10); restored.advance(10);
  expect(restored.checkpoint()).toEqual(physical.checkpoint());
  expect(project(quote,f.options,[],() => true,[{ ...paid,source: 'foreign-source' }])).toEqual({ status: 'deferred',reason: 'motion-incumbent-binding' });
  const capture = createNativeStartupMotionCapture(f.state).prepareSource(quote,f.options,[],() => true,['incumbent']);
  if (capture.status !== 'captured') throw new Error(capture.reason);
  Game.time++;
  expect(capture.begin(() => true,[]).next()).toEqual({ done: true,value: { status: 'deferred',reason: 'motion-incumbent-binding' } });
  const assembly = capture.begin(() => true,[paid]);
  let stage = assembly.next();
  while (!stage.done) stage = assembly.next();
  expect(stage.value).toEqual(projected);
});

function paidOpening(f: ReturnType<typeof fixture>,quote: NativeMotionQuote) {
  const plan = quote.plan,owner = remoteFleetOwner({ home: plan.home,room: plan.room,source: plan.source,kind: 'courier' });
  const basis: PaidCourierOpening = { observed: { observedAt: quote.observedAt,name: 'incumbent',unit: 'native-paid',owner,
    position: plan.endpoint.deposit,energy: 16,fatigue: 2,activeAt: 0,retireAt: 900,expiresAt: 1400,stage: 'deliver' },
    continuation: { stage: 'deliver',readyAt: quote.observedAt,requestRemaining: 16 } };
  quote.facts.workers.push({ name: 'incumbent',owner,position: plan.endpoint.deposit,ticksToLive: 1400-quote.observedAt,
    spawning: false,energy: 16,usedCapacity: 16,fatigue: 2,body: plan.courier.map(type => ({ type,hits: 100,boost: null })) });
  const measured = compileStartupMotionGeometry(quote,f.options.births,f.environment,() => true);
  if (measured.status !== 'ready') throw new Error(measured.reason);
  const compiled = paidCourierContinuationInput({ plan,cohort: { home: plan.home,room: plan.room,source: plan.source,generation: 1,endpoint: plan.endpoint.id },
    paid: { request: 'incumbent',owner,body: [...plan.courier],capacity: plan.courier.filter(part => part === 'carry').length*50,
      startAt: 0,activeAt: 0,retireAt: 900,expiresAt: 1400 } },basis,[...quote.legs.slice(2),{ path: [],ticks: 0,operations: 0,arrival: plan.endpoint.deposit }],
    [plan.spawn.exit,plan.endpoint.deposit,plan.collection,plan.endpoint.deposit],1)!;
  return { ...compiled,basis,observedAt: quote.observedAt,unit: basis.observed.unit,source: plan.source,
    routeVersion: 'measured',topologyVersion: f.environment.topology,terrain: measured.geometry.terrain };
}

test('native source projections share one cash and spawn queue from a consistent observation',() => {
  const f = fixture();
  const cost = bodyCost(f.quote.plan.courier);
  f.quote.facts.stock.availableSpawnEnergy = cost;
  f.quote.facts.stock.availableEnergy = cost;
  const second = structuredClone(f.quote);
  second.plan.source = 'source-second'; second.facts.source.id = second.plan.source;
  second.identity = JSON.stringify([second.plan,JSON.stringify(['startup-fixed-service-v3','topology'])]);
  const group = (quote: NativeMotionQuote,suffix: string) => ({
    quote,blockers: [],paid: [],
    options: { ...f.options,protectedEnergy: 0,horizon: 45,births: f.options.births.filter(birth => birth.kind === 'courier').map(birth => ({
      ...birth,retireTicks: quote.legs.find(leg => leg.kind === 'courier-loaded')!.ticks+1,
      request: { ...birth.request,id: birth.request.id+suffix,name: birth.request.name+suffix,expiresAt: 40 },
    })) },
  });
  const paid = paidOpening(f,second),first = group(f.quote,'-a'),other = { ...group(second,'-b'),paid: [paid] };
  f.quote.facts.workers.push(...second.facts.workers);
  const project = createNativeStartupHomeMotionProjection(f.state);
  const read = vi.spyOn(f.state,'read');
  const ready = project([other,first]);
  expect(read.mock.calls.filter(([key]) => key === 'spawning/W0N1')).toHaveLength(1);
  expect(read.mock.calls.filter(([key]) => key === 'remoteFleet/W0N1')).toHaveLength(1);
  if (ready.status !== 'ready') throw new Error(ready.reason);
  expect(ready.input.spawning.cash.homeEnergy).toBe(cost);
  expect(ready.input.spawning.requests.map(request => request.id)).toEqual(['future-courier-a','future-courier-b']);
  const home = createStartupHomeProject(ready.input);
  home.advance(20);
  const closed = home.checkpoint();
  expect(closed.timeline.births).toMatchObject([{ request: 'future-courier-a',cost }]);
  expect(closed.sources.find(source => source.id === second.plan.source)?.settled).toMatchObject([{ request: paid.initial.id,energy: 16 }]);
  expect(closed.sources.find(source => source.id === f.quote.plan.source)?.settled).toEqual([]);
  expect(closed.timeline.funding.bank).toBe(16);
  const replay = createStartupHomeProject(ready.input,JSON.parse(JSON.stringify(closed)));
  home.advance(26); replay.advance(26);
  expect(home.result()).toEqual(replay.result());
  expect(home.result().spawning.cash.birthEnergy).toBe(cost);
  expect(home.result().spawning.cash.deliveredEnergy).toBe(16);
  second.facts.stock.availableEnergy++;
  expect(project([first,other])).toEqual({ status: 'deferred',reason: 'home-motion-economy' });
});

test('paid projection restores only the observed pickup booking while retaining external stock commitments',() => {
  const f = fixture(),{ quote } = f,paid = paidOpening(f,quote),observed = paid.basis.observed;
  quote.facts.station.facts = { status: 'ready',id: 'station',remainingProgress: 0,energy: 100,claimedEnergy: 80,availableEnergy: 20,
    capacity: 2000,hits: 250000,hitsMax: 250000,ticksToDecay: 99 };
  const plan = quote.plan,request = { id: 'current',owner: 'booking-owner',source: 'station',sink: plan.endpoint.id,resource: 'energy',
    quantity: 30,priority: 0,expiresAt: 20 };
  Object.assign(quote.facts.endpoint,{ freeCapacity: 100,claimedCapacity: 60,availableCapacity: 40 });
  const id = 'current-trip',scope = taskScope(observed.name,id),pool = logisticsPool('stock','station','energy');
  observed.energy = 0; observed.fatigue = 0; observed.position = plan.collection; observed.stage = 'collect';
  observed.task = { id,request,record: { id,kind: 'haul',phase: 'work',payload: { request },wakeAt: 1,retries: 0,expiresAt: 20 },
    wakeAt: 1,expiresAt: 20,remaining: 30,receipts: [] };
  paid.basis.continuation = { stage: 'collect',readyAt: 1,requestRemaining: 30 };
  paid.initial = { ...paid.initial,energy: 0,phase: 'collect' };
  paid.opening = { ...paid.opening,fatigue: 0,plan: { ...paid.opening.plan,origin: plan.collection,path: [] } };
  Object.assign(quote.facts.workers[0]!,{ position: plan.collection,energy: 0,usedCapacity: 0,fatigue: 0 });
  f.state.write('quantity-reservations/empire',{ owner: 'quantity-reservations',version: 1,data: { claims: [
    { id: logisticsPool('booking',request.owner,request.id,scope),owner: request.owner,holder: observed.name,scope,expiresAt: 3,allocations: [{ pool,amount: 30 },{ pool: logisticsPool('capacity',plan.endpoint.id),amount: 30 }] },
    { id: 'external',owner: request.owner,holder: observed.name,scope: 'unrelated-task',expiresAt: 4,allocations: [{ pool,amount: 50 }] },
  ] } });
  const ready = createNativeStartupMotionProjection(f.state)(quote,{ ...f.options,births: [] },[],() => true,[paid]);
  if (ready.status !== 'ready') throw new Error(ready.reason);
  expect(ready.input.initial?.containerEnergy).toBe(50);
  expect(ready.input.containerCapacity).toBe(1950);
  expect(ready.input.motion?.openings?.[0]?.pickupBooking).toEqual({ amount: 30,expiresAt: 2 });
  expect(ready.input.motion?.openings?.[0]?.sinkBooking).toEqual({ amount: 30,expiresAt: 2 });
  expect(ready.input.homeSink.freeCapacity).toBe(70);
  const projection = createStartupProject(ready.input);
  projection.advance(1);
  expect(projection.checkpoint().couriers[0]?.cargo).toBe(30);
  expect(projection.checkpoint().delivery.containerEnergy).toBe(20);
});

test('a reflected withdrawal releases its exact stock claim without creating new courier cargo',() => {
  const f = fixture(),{ quote } = f,paid = paidOpening(f,quote),observed = paid.basis.observed;
  quote.facts.station.facts = { status: 'ready',id: 'station',remainingProgress: 0,energy: 68,claimedEnergy: 82,availableEnergy: 0,
    capacity: 2000,hits: 250000,hitsMax: 250000,ticksToDecay: 99 };
  const request = { id: 'current',owner: 'booking-owner',source: 'station',sink: quote.plan.endpoint.id,resource: 'energy',
    quantity: 62,priority: 0,expiresAt: 20 };
  const id = 'current-trip',scope = taskScope(observed.name,id),pool = logisticsPool('stock','station','energy');
  observed.stage = 'pending';
  observed.task = { id,request,record: { id,kind: 'haul',phase: 'work',payload: { request },wakeAt: 1,retries: 0,expiresAt: 20 },
    wakeAt: 1,expiresAt: 20,remaining: 62,receipts: [] };
  paid.basis.reflectedEffect = { id: 'withdrawn',kind: 'withdraw',amount: 16,issuedAt: 0,postedAmount: 0,projectedIncome: 0 };
  f.state.write('quantity-reservations/empire',{ owner: 'quantity-reservations',version: 1,data: { claims: [
    { id: logisticsPool('booking',request.owner,request.id,scope),owner: request.owner,holder: observed.name,scope,expiresAt: 3,allocations: [{ pool,amount: 62 }] },
    { id: 'external',owner: request.owner,holder: observed.name,scope: 'other-task',expiresAt: 3,allocations: [{ pool,amount: 20 }] },
  ] } });
  const booking = observedOpeningBookings(f.state,quote,[paid]);
  expect(booking?.restoredStock).toBe(48);
  expect(booking?.paid[0]?.initial.energy).toBe(16);
  expect(booking?.paid[0]?.opening.pickupBooking).toBeUndefined();
  delete paid.basis.reflectedEffect;
  expect(observedOpeningBookings(f.state,quote,[paid])?.restoredStock).toBe(0);
});


test('paid recurring legs require the current quote, ordered rooms and exact movement request',() => {
  const { quote } = fixture();
  const requests = startupTravelLegs(quote.plan).slice(2);
  expect(retainedRecurringLegs(quote,quote.observedAt,quote.rooms,'topology',requests)).toEqual(quote.legs.slice(2));
  expect(retainedRecurringLegs(quote,quote.observedAt+1,quote.rooms,'topology',requests)).toEqual([]);
  expect(retainedRecurringLegs(quote,quote.observedAt,[...quote.rooms].reverse(),'topology',requests)).toEqual([]);
  expect(retainedRecurringLegs(quote,quote.observedAt,quote.rooms,'changed',requests)).toEqual([]);
  const altered = requests.map(leg => ({ ...leg,blocked: [...(leg.blocked ?? []),quote.plan.spawn.exit] }));
  expect(retainedRecurringLegs(quote,quote.observedAt,quote.rooms,'topology',altered)).toEqual([]);
});


test('paid leg stages keep captured paths when the caller changes the quote between slices',() => {
  const { quote,environment } = fixture();
  const requests = startupTravelLegs(quote.plan).slice(2);
  const recurring = quote.legs.slice(2);
  const expected = recurring[1]!.path![0]!.x;
  const stages = stageContinuationLegs(requests,recurring,createMotionTerrain(environment),() => {
    throw new Error('Retained legs must not search again');
  });
  if (stages.status !== 'ready') throw new Error(stages.reason);
  expect(stages.advance(() => true,1)).toEqual({ status: 'pending' });
  recurring[1]!.path![0]!.x = 50;
  expect(stages.advance(() => true,1)).toEqual({ status: 'pending' });
  const result = stages.advance(() => true,1);
  if (result.status !== 'ready') throw new Error('Expected the third captured leg to complete the stage');
  expect(result.legs[1]!.path![0]!.x).toBe(expected);
});
