import { createPlannedExitGuard } from '../../src/capabilities/economy/startup/home/spawn-exits';
import { remoteFleetOwner } from '../../src/features/remotes/fleet/identity';
import { occupiedGoalRequests } from '../../src/capabilities/economy/startup/courier-trips/traffic-recovery';
import { assessStartupHomeSource } from '../../src/capabilities/economy/startup/home/assessment';
import { projectCourierDispatch } from '../../src/capabilities/economy/startup/home/courier-dispatch';
import { expect,test } from 'vitest';
import { startupLaborProject } from '../fixtures/startup-labor-project';
import { startupHomeBirthInput,startupHomeHouseholdInput,startupHomeInput } from '../fixtures/startup-home';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
test('two source inventories share one sink and receipt-funded home cash ledger',() => {
  const project = createStartupHomeProject(startupHomeInput()); project.advance(31); const result = project.result();
  expect(result.spawning.births).toEqual([]); expect(result.spawning.cash.birthEnergy).toBe(0);
  expect(result.spawning.cash.deliveredEnergy).toBe(50); expect(result.spawning.cash.endingEnergy).toBe(50);
  expect(result.sink.acceptedEnergy).toBe(50);
  expect(result.sources.map(source => source.delivery.receipts.map(receipt => [receipt.request,receipt.tick,receipt.energy]))).toEqual([[['a',7,32]],[['b',7,18]]]);
  expect(result.sources.map(source => source.delivery.courierCargoEnergy)).toEqual([0,14]);
});
test('bounded home advancement and caller mutation preserve the same joint result',() => {
  const input = startupHomeInput(),project = createStartupHomeProject(input),expected = createStartupHomeProject(startupHomeInput());
  input.sources[0]!.initial!.couriers[0]!.energy = 0; input.sink.freeCapacity = 0;
  for (let tick = 0; tick < 31; tick++) project.advance(1);
  expected.advance(31); expect(project.result()).toEqual(expected.result());
});
test('conflicting shared terrain and duplicate paid bodies cannot enter joint planning',() => {
  const input = startupHomeInput(); input.sources[1]!.motion.terrain[0]!.position = { ...input.sources[0]!.motion.terrain[0]!.position }; input.sources[1]!.motion.terrain[0]!.rate = 10;
  expect(() => createStartupHomeProject(input)).toThrow('Conflicting home terrain');
  const duplicate = startupHomeInput(); duplicate.sources[1]!.initial!.couriers[0]!.id = 'a';
  expect(() => createStartupHomeProject(duplicate)).toThrow();
});

test('source requests use one home spawn slot and each body is charged once',() => {
  const input = startupHomeBirthInput();
  const project = createStartupHomeProject(input); project.advance(31); const result = project.result();
  expect(result.spawning.births.map(birth => [birth.startAt,birth.activeAt,birth.cost])).toEqual([[0,6,100],[6,12,100]]);
  expect(result.spawning.cash.birthEnergy).toBe(200); expect(result.spawning.cash.endingEnergy).toBe(0);
});
test('identical shared blocker facts are one occupant and still delay the affected source',() => {
  const input = startupHomeInput(),blocker = { unit: 'home-actor',position: { room: 'W0N1',x: 13,y: 25 },startAt: 2,endAt: 4 };
  for (const source of input.sources) source.motion.blockers = [blocker];
  const project = createStartupHomeProject(input); project.advance(31); const result = project.result();
  expect(result.sources[0]!.delivery.receipts.map(receipt => [receipt.tick,receipt.energy])).toEqual([[9,18]]);
  expect(result.sources[1]!.delivery.receipts.map(receipt => [receipt.tick,receipt.energy])).toEqual([[7,32]]);
  expect(result.spawning.cash.deliveredEnergy).toBe(50);
});

test('opening stock held for a paid claimant stays unavailable to the earlier collector',() => {
  const input = startupHomeInput(),[first,second] = input.sources;
  const a = first!.initial!.couriers[0]!,b = second!.initial!.couriers[0]!;
  const routes = [...first!.motion.routes,...second!.motion.routes];
  const opening = (worker: typeof a,index: number,readyAt: number) => ({
    request: worker.id,owner: routes[index]!.loaded.owner,readyAt,fatigue: 0,
    plan: { ...routes[index]!.loaded,path: [] },
  });
  const source = { ...first!,initial: { containerEnergy: 32,miner: null,couriers: [
    { ...a,phase: 'collect' as const,energy: 0 },{ ...b,phase: 'collect' as const,energy: 0,availableAt: 2 },
  ] },motion: { ...first!.motion,routes,terrain: [...first!.motion.terrain,...second!.motion.terrain],openings: [
    opening(a,0,0),{ ...opening(b,1,2),pickupBooking: { amount: 32,expiresAt: 3 } },
  ] } };
  const shared = { ...input,sources: [source] },project = createStartupHomeProject(shared);
  project.advance(1);
  const saved = project.checkpoint();
  expect(saved.sources[0]!.couriers.map(worker => worker.cargo)).toEqual([0,0]);
  expect(saved.sources[0]!.delivery.containerEnergy).toBe(32);
  const restored = createStartupHomeProject(shared,JSON.parse(JSON.stringify(saved)));
  project.advance(30); restored.advance(30);
  expect(project.result().sources[0]!.delivery.receipts).toMatchObject([{ request: 'b',energy: 32 }]);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
});

test('the earlier delivery cannot consume another source’s live sink booking',() => {
  const input = startupHomeInput();
  for (const source of input.sources) {
    const worker = source.initial!.couriers[0]!;
    const opening = source.motion.openings![0]!;
    worker.availableAt = 0;
    opening.readyAt = opening.fatigue = 0;
    opening.plan = { ...opening.plan,origin: source.motion.routes[0]!.empty.origin,path: [] };
  }
  input.sources[1]!.motion.openings![0]!.sinkBooking = { amount: 32,expiresAt: 2 };
  const project = createStartupHomeProject(input);
  project.advance(1);
  const checkpoint = project.checkpoint();
  expect(checkpoint.sink.free).toBe(0);
  expect(checkpoint.timeline.funding.bank).toBe(0);
  const restored = createStartupHomeProject(input,JSON.parse(JSON.stringify(checkpoint)));
  project.advance(30); restored.advance(30);
  expect(project.result().sources.map(source => source.delivery.receipts.map(receipt => receipt.energy))).toEqual([[18],[32]]);
  expect(project.result().spawning.cash.deliveredEnergy).toBe(50);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
});

test('outside scout movement competes for a courier tile and survives checkpoint restore',() => {
  const input = startupHomeInput(),unit = 'scout';
  const routeTile = { room: 'W0N1',x: 13,y: 25 };
  const north = { ...routeTile,y: 24 };
  const frame = (tick: number,from: typeof routeTile,to: typeof routeTile) => ({
    tick,occupants: [{ unit,position: from }],requests: [{ unit,owner: unit,priority: 1,mobile: true,from,to }],
  });
  input.outsideTraffic = [frame(2,north,routeTile),frame(3,routeTile,north)];
  const project = createStartupHomeProject(input);
  project.advance(3);
  const checkpoint = JSON.parse(JSON.stringify(project.checkpoint()));
  expect(() => createStartupHomeProject(startupHomeInput(),checkpoint)).toThrow();
  const restored = createStartupHomeProject(input,checkpoint);
  project.advance(28); restored.advance(28);
  expect(project.result().sources.map(source => source.delivery.receipts.map(receipt => [receipt.tick,receipt.energy])))
    .toEqual([[[8,18]],[[7,32]]]);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
});

test('outside traffic refuses a teleport or reuse of a paid courier identity',() => {
  const input = startupHomeInput(),position = { room: 'W0N1',x: 13,y: 24 };
  const request = { unit: 'scout',owner: 'scout',priority: 0,mobile: true,from: position,to: { ...position,x: 17 } };
  input.outsideTraffic = [{ tick: 0,occupants: [{ unit: 'scout',position }],requests: [request] }];
  expect(() => createStartupHomeProject(input)).toThrow('Invalid home outside traffic move');
  input.outsideTraffic = [{ tick: 0,occupants: [{ unit: 'a',position }],requests: [] }];
  expect(() => createStartupHomeProject(input)).toThrow('Invalid home outside traffic actors');
});

test('a prospective outside route advances with courier traffic and resumes from its cursor',() => {
  const input = startupHomeInput();
  const origin = { room: 'W0N1',x: 13,y: 24 },crossing = { ...origin,y: 25 },exit = { ...origin,x: 14 };
  input.outsideMotion = {
    actors: [{ readyAt: 2,fatigue: 0,plan: { unit: 'scout',owner: 'scout',priority: 1,weight: 0,recovery: 2,
      origin,path: [crossing,exit] } }],
    terrain: [origin,exit].map(position => ({ position,rate: 2 })),
  };
  input.courierDispatch = [{ tick: 3,requests: ['b'] }];
  const project = createStartupHomeProject(input);
  project.advance(3);
  const saved = JSON.parse(JSON.stringify(project.checkpoint()));
  expect(saved.outside).toMatchObject([{ unit: 'scout',position: crossing,index: 1,lastAt: 2 }]);
  const restored = createStartupHomeProject(input,saved);
  restored.advance(1);
  expect(restored.checkpoint().outside).toMatchObject([{ unit: 'scout',position: exit,index: 2,arrivedAt: 4 }]);
  expect(restored.checkpoint().sources[0]?.trips[0]?.transit.index).toBe(0);
  project.advance(28); restored.advance(27);
  expect(restored.result().sources.map(source => source.delivery.receipts.map(receipt => receipt.tick))).toEqual([[9],[7]]);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
  expect(restored.checkpoint().outside).toMatchObject([{ unit: 'scout',position: exit,index: 2,arrivedAt: 4 }]);
  saved.outside[0].readyAt++;
  expect(() => createStartupHomeProject(input,saved)).toThrow('Invalid outside motion clock');
});

test('missed courier dispatch holds movement and service while pending receipts settle',() => {
  const input = startupHomeInput();
  input.courierDispatch = [{ tick: 2,requests: ['b'] },{ tick: 7,requests: [] }];
  const project = createStartupHomeProject(input);
  project.advance(3);
  const saved = JSON.parse(JSON.stringify(project.checkpoint()));
  expect(saved.sources.map((source: { trips: { transit: { index: number } }[] }) => source.trips[0]?.transit.index)).toEqual([0,1]);
  const restored = createStartupHomeProject(input,saved);
  project.advance(28); restored.advance(28);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
  expect(project.result().sources.map(source => source.delivery.receipts.map(receipt => [receipt.tick,receipt.energy])))
    .toEqual([[[9,18]],[[7,32]]]);
});

test('dispatch projection rotates after completed visits and accounts for miners and expiring bodies',() => {
  const actors = [
    { name: 'a',request: 'a-carrier',activeAt: 0,expiresAt: 4 },
    { name: 'b',activeAt: 0,expiresAt: 4 },
    { name: 'c',request: 'c-carrier',activeAt: 1,expiresAt: 3 },
  ];
  expect(projectCourierDispatch(actors,'a',[1,1,0,2]).map(frame => frame.requests))
    .toEqual([[],['c-carrier'],[],['a-carrier']]);
  expect(projectCourierDispatch(actors,'gone',[1]).map(frame => frame.requests)).toEqual([['a-carrier']]);
});


test('a scheduled outside actor appears at its birth tile and restores across that boundary',() => {
  const input = startupHomeInput(),origin = { room: 'W0N1',x: 13,y: 24 },destination = { ...origin,x: 14 };
  input.outsideMotion = { actors: [{ appearsAt: 3,readyAt: 4,fatigue: 0,
    plan: { unit: 'future-miner',owner: 'home',priority: 1,weight: 0,recovery: 2,origin,path: [destination] } }],
    terrain: [origin,destination].map(position => ({ position,rate: 2 })) };
  const project = createStartupHomeProject(input);
  project.advance(3);
  const beforeBirth = project.checkpoint();
  expect(beforeBirth.outside).toEqual([]);
  const resumed = createStartupHomeProject(input,beforeBirth);
  resumed.advance(1);
  const spawning = resumed.checkpoint();
  expect(spawning.outside).toMatchObject([{ unit: 'future-miner',position: origin,index: 0,lastAt: 3 }]);
  expect(() => createStartupHomeProject(input,{ ...spawning,outside: [] })).toThrow('Invalid transit frame');
  const born = createStartupHomeProject(input,spawning);
  project.advance(2);
  born.advance(1);
  expect(born.checkpoint().outside).toMatchObject([{ position: destination,index: 1,lastAt: 4,arrivedAt: 5 }]);
  expect(born.checkpoint()).toEqual(project.checkpoint());
});


test('a pending selected spawn protects its exit from modeled couriers until activation',() => {
  const input = startupHomeInput(),request = 'new-miner',exit = { room: 'W0N1',x: 13,y: 25 };
  const spawn = input.spawning.spawns[0]!;
  input.spawning.requests = [{ id: request,name: request,owner: 'paid-owner',room: 'W0N1',body: ['carry','move','work'],
    priority: 1,readyAt: 0,expiresAt: 30,placement: { spawn: spawn.id,exit } }];
  input.spawning.cash.homeEnergy = 200;
  input.spawning.funding = { capacity: 200,initialEnergy: 200,refills: [] };
  input.sources[0]!.requests = [request];
  input.sources[0]!.project.workers = [{ request,travelTicks: 2,retireTicks: 3 }];
  const project = createStartupHomeProject(input);
  project.advance(8);
  const before = project.checkpoint();
  expect(before.timeline.births[0]).toMatchObject({ request,startAt: 0,activeAt: 9 });
  expect(before.sources[0]!.trips[0]!.transit.position).not.toEqual(exit);
  const resumed = createStartupHomeProject(input,before);
  resumed.advance(2);
  expect(resumed.checkpoint().sources[0]!.trips[0]!.transit.position).toEqual(exit);
});


test('a bound exit detour continues from its checkpoint when an ordinary leg becomes reserved',() => {
  const input = startupHomeInput(),source = input.sources[0]!,route = source.motion.routes[0]!;
  const exit = route.empty.path[0]!,detour = { ...exit,y: 24 };
  route.exitDetour = { empty: { ...route.empty,path: [detour,route.empty.path[1]!] } };
  source.motion.terrain = [...source.motion.terrain,{ position: detour,rate: 2 }];
  const request = 'new-miner',spawn = input.spawning.spawns[0]!;
  input.spawning.requests = [{ id: request,name: request,owner: 'home',room: 'W0N1',body: ['carry','move','work'],
    priority: 1,readyAt: 6,expiresAt: 30,placement: { spawn: spawn.id,exit } }];
  input.spawning.cash.homeEnergy = 200;
  input.spawning.funding = { capacity: 200,initialEnergy: 200,refills: [] };
  source.requests = [request];
  source.project.workers = [{ request,travelTicks: 2,retireTicks: 3 }];
  const project = createStartupHomeProject(input);
  project.advance(9);
  const saved = project.checkpoint(),trip = saved.sources[0]!.trips[0]!;
  expect(trip).toMatchObject({ detouring: true,leg: 'empty',transit: { position: detour,index: 1 } });
  const restored = createStartupHomeProject(input,saved);
  project.advance(1); restored.advance(1);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
  expect(restored.checkpoint().sources[0]!.trips[0]).toMatchObject({ detouring: true,transit: { position: route.empty.path[1],index: 2 } });
});


const sourceReturnPolicy = { minimumRecoveryMargin: 0,minimumDeliveredEnergy: 20,maximumRecoveryTicks: 30,maximumHouseholdCapital: 500 };

test('each source must recover its own opening inventory from its own settled receipts',() => {
  const input = startupHomeInput(),project = createStartupHomeProject(input);
  project.advance(8);
  const restored = createStartupHomeProject(input,JSON.parse(JSON.stringify(project.checkpoint())));
  restored.advance(23);
  const result = restored.result();
  expect(result.spawning.cash.deliveredEnergy).toBe(50);
  expect(assessStartupHomeSource(result,'a',30,sourceReturnPolicy)).toMatchObject({ accepted: true,deliveredEnergy: 32,recoveryAt: 7,recoveryMargin: 0 });
  expect(assessStartupHomeSource(result,'b',30,sourceReturnPolicy)).toMatchObject({ accepted: false,deliveredEnergy: 18,recoveryAt: null,recoveryMargin: -14,
    rejected: ['delivery','recovery-deadline','final-return'] });
});

test('source return excludes fulfilled household births and refills from remote performance',() => {
  const project = createStartupHomeProject(startupHomeBirthInput());
  project.advance(31);
  expect(project.result().sources.map(source => source.projectReturn.birthEnergy)).toEqual([100,100]);
  const sharedHousehold = createStartupHomeProject(startupHomeHouseholdInput());
  sharedHousehold.advance(31);
  const result = sharedHousehold.result();
  expect(result.household).toMatchObject({ birthEnergy: 100,refilledEnergy: 50,fulfilled: true });
  expect(assessStartupHomeSource(result,'a',30,sourceReturnPolicy)).toMatchObject({ status: 'assessed',deliveredEnergy: 32,recoveryMargin: 0 });
});

test('an unfulfilled refill schedule defers assessment even with positive remote receipts',() => {
  const input = startupHomeHouseholdInput(), household = input.household!;
  input.household = { ...household,redistribution: { ...household.redistribution,trips: household.redistribution.trips.map(trip => ({ ...trip,pickupAt: 5 })) } };
  const project = createStartupHomeProject(input);
  project.advance(31);
  expect(assessStartupHomeSource(project.result(),'a',30,sourceReturnPolicy)).toEqual({ status: 'deferred',reason: 'unfulfilled-household' });
});

test('a competing birth invalidates a refill quote even if the carrier activates before pickup',() => {
  const input = startupHomeHouseholdInput(),trip = input.household!.redistribution.trips[0]!;
  trip.pickupAt = 10;
  trip.birth = { spawn: 'spawn',startAt: 0,activeAt: 6,cost: 100 };
  input.spawning.cash.homeEnergy += 50;
  input.spawning.funding = { capacity: 150,initialEnergy: 150,refills: [] };
  const uncontended = createStartupHomeProject(input);
  uncontended.advance(31);
  expect(uncontended.result().household).toMatchObject({ fulfilled: true,refilledEnergy: 50 });

  input.competingBirths = ['expense'];
  input.spawning.requests = [...input.spawning.requests,{
    id: 'expense',name: 'expense',owner: 'local',room: 'W0N1',body: ['move'],priority: -1,readyAt: 0,expiresAt: 31,
    placement: { spawn: 'spawn',exit: { room: 'W0N1',x: 17,y: 25 } },
  }];
  const crowded = createStartupHomeProject(input);
  crowded.advance(9);
  const restored = createStartupHomeProject(input,JSON.parse(JSON.stringify(crowded.checkpoint())));
  restored.advance(22);
  const result = restored.result();
  expect(result.spawning.births).toMatchObject([{ request: 'expense',startAt: 0,cost: 50 },{ request: 'house',startAt: 3,activeAt: 9,cost: 100 }]);
  expect(result.household).toMatchObject({ fulfilled: false,refilledEnergy: 0 });
  expect(assessStartupHomeSource(result,'a',30,sourceReturnPolicy)).toEqual({ status: 'deferred',reason: 'unfulfilled-household' });
});

test('settled household work is charged separately and arbitrary upkeep still defers assessment',() => {
  const labor = startupLaborProject('build'), input = startupHomeInput();
  input.spawning = { ...labor.project.spawning,requests: labor.project.spawning.requests.filter(request => request.owner === 'home') };
  const calendar = labor.household!;
  const [refill] = calendar.redistribution.trips;
  input.household = { ...calendar,redistribution: { ...calendar.redistribution,trips: [{ ...refill!,pickupAt: 15 }] } };
  input.sink = labor.homeSink;
  const project = createStartupHomeProject(input);
  project.advance(12);
  const restored = createStartupHomeProject(input,JSON.parse(JSON.stringify(project.checkpoint())));
  restored.advance(101);
  const result = restored.result();
  expect(result.household).toMatchObject({ birthEnergy: 300,constructionEnergy: 10,upkeepEnergy: 0,refilledEnergy: 50,fulfilled: true });
  const policy = { ...sourceReturnPolicy,maximumRecoveryTicks: 100 };
  expect(assessStartupHomeSource(result,'a',100,policy)).toMatchObject({ status: 'assessed' });
  input.spawning.cash.flows = [{ id: 'unbound-upkeep',kind: 'upkeep',spending: 'outside-spawn',energy: 1,firstTick: 0,interval: null,occurrences: 1 }];
  const contaminated = createStartupHomeProject(input);
  contaminated.advance(101);
  expect(assessStartupHomeSource(contaminated.result(),'a',100,policy)).toEqual({ status: 'deferred',reason: 'unattributed-home-cost' });
});


test('a collection detour bypasses a peer waiting for stock and resumes from the alternate cursor',() => {
  const input = startupHomeInput(),[source,peer] = input.sources;
  const route = source!.motion.routes[0]!,peerRoute = peer!.motion.routes[0]!;
  const point = (x: number,y: number) => ({ room: 'W0N1',x,y });
  const approach = point(11,25),collection = point(13,25),bypass = point(12,24);
  route.empty = { ...route.empty,path: [approach,peerRoute.loaded.origin,collection] };
  route.approach = { ...route.approach,path: route.empty.path };
  route.loaded = { ...route.loaded,origin: collection,path: [point(12,25),approach,route.empty.origin] };
  route.collectionDetour = { empty: { ...route.empty,path: [approach,bypass,collection] } };
  source!.initial!.containerEnergy = 32;
  source!.motion.terrain = [...source!.motion.terrain,{ position: bypass,rate: 2 }];
  const peerWorker = peer!.initial!.couriers[0]!,opening = peer!.motion.openings![0]!;
  peerWorker.phase = 'collect'; peerWorker.energy = 0; peerWorker.availableAt = 0;
  opening.plan = { ...opening.plan,origin: peerRoute.loaded.origin,path: [] }; opening.fatigue = 0;
  const project = createStartupHomeProject(input);
  project.advance(10);
  const saved = JSON.parse(JSON.stringify(project.checkpoint()));
  expect(saved.sources[0].trips[0]).toMatchObject({ detouring: 'collection',transit: { position: bypass,index: 2 } });
  const restored = createStartupHomeProject(input,saved);
  restored.advance(21); project.advance(21);
  expect(restored.result()).toEqual(project.result());
  expect(restored.result().sources[0]!.delivery.receipts.map(receipt => receipt.energy)).toEqual([32,18]);
});

test('an occupied exact goal holds a recovering courier until the goal clears, including after restore',() => {
  const input = startupHomeInput();
  const source = input.sources[0]!,opening = source.motion.openings![0]!;
  opening.fatigue = 0;
  const goal = opening.plan.path.at(-1)!;
  const next = opening.plan.path[0]!;
  input.avoidOccupiedCourierGoals = true;
  input.outsideTraffic = [
    { tick: opening.readyAt,occupants: [{ unit: 'blocker',position: next }],requests: [] },
    { tick: opening.readyAt+1,occupants: [{ unit: 'blocker',position: goal }],requests: [] },
  ];
  const project = createStartupHomeProject(input);
  project.advance(opening.readyAt+1);
  const saved = project.checkpoint();
  expect(saved.sources[0]!.trips[0]).toMatchObject({ recoveringTraffic: true,transit: { index: 0 } });
  expect(() => createStartupHomeProject({ spawning: input.spawning,sink: input.sink,sources: input.sources,outsideTraffic: input.outsideTraffic! },saved)).toThrow();
  const restored = createStartupHomeProject(input,saved);
  restored.advance(1);
  expect(restored.checkpoint().sources[0]!.trips[0]!.transit.index).toBe(0);
  restored.advance(1);
  expect(restored.checkpoint().sources[0]!.trips[0]!.transit.index).toBe(1);
  project.advance(2);
  expect(restored.checkpoint()).toEqual(project.checkpoint());
});

test('occupied service goals do not suppress an exit-tile departure',() => {
  const source = startupHomeInput().sources[0]!,opening = source.motion.openings![0]!;
  const project = createStartupHomeProject(startupHomeInput());
  project.advance(opening.readyAt+1);
  const trip = project.checkpoint().sources[0]!.trips[0]!;
  const goal = opening.plan.path.at(-1)!;
  const transit = { ...trip.transit,position: { ...goal,x: 49 } };
  const recovering = { ...trip,transit,recoveringTraffic: true as const };
  const occupants = [{ unit: 'blocker',position: goal }];
  expect(occupiedGoalRequests([recovering],[opening.plan],[transit],occupants,[transit.unit])).toEqual([transit.unit]);
});

test('couriers from different remote rooms compete with home construction for one bank',() => {
  const input = startupHomeBirthInput(),home = input.spawning.room;
  const east = [{ room: home,x: 48,y: 1 },{ room: 'E0N1',x: 0,y: 1 },{ room: 'E0N1',x: 1,y: 1 }];
  const north = [{ room: home,x: 47,y: 1 },{ room: 'W0N2',x: 47,y: 49 },{ room: 'W0N2',x: 47,y: 48 }];
  const exits = [{ room: home,x: 49,y: 1 },{ room: home,x: 47,y: 0 }];
  input.spawning.requests = input.spawning.requests.map((request,index) => {
    const source = input.sources[index]!,route = source.motion.routes[0]!;
    const [station,entry,collection] = (index === 0 ? east : north) as [typeof east[number],typeof east[number],typeof east[number]];
    const owner = remoteFleetOwner({ home,room: collection.room,source: source.id,kind: 'courier' });
    const empty = { ...route.empty,owner,origin: station,path: [entry,collection] };
    const loaded = { ...route.loaded,owner,origin: collection,path: [exits[index]!,station] };
    source.motion.routes = [{ ...route,approach: empty,empty,loaded }];
    source.motion.terrain = [station,entry,collection,exits[index]!].map(position => ({ position,rate: 2 }));
    return { ...request,owner };
  });
  input.spawning.cash = { ...input.spawning.cash,homeEnergy: 250,flows: [
    { id: 'build-extension',kind: 'home-construction',energy: 55,firstTick: 2,interval: null,occurrences: 1 },
  ] };

  const contended = createStartupHomeProject(input);
  contended.advance(6);
  const resumed = createStartupHomeProject(input,JSON.parse(JSON.stringify(contended.checkpoint())));
  const available = createStartupHomeProject({ ...input,spawning: { ...input.spawning,cash: { ...input.spawning.cash,flows: [] } } });
  for (const project of [contended,resumed]) project.advance(25);
  available.advance(31);
  expect(resumed.result()).toEqual(contended.result());
  expect(available.result().spawning.births.map(birth => birth.request)).toEqual(['request:0','request:1']);
  const { spawning,sources } = contended.result();
  expect(spawning.births.map(birth => birth.request)).toEqual(['request:0']);
  expect(spawning.cash).toMatchObject({ birthEnergy: 100,homeConstructionEnergy: 55,endingEnergy: 95 });
  expect(sources.map(source => source.projectReturn.birthEnergy)).toEqual([100,0]);
});

test('a calendared competing birth consumes shared capital once and has no source return',() => {
  const input = startupHomeBirthInput();
  const request = { id: 'local',name: 'local',owner: 'local',room: input.spawning.room,body: ['move'] as ['move'],
    priority: -100,readyAt: 0,expiresAt: 30,
    placement: { spawn: input.spawning.spawns[0]!.id,exit: { room: input.spawning.room,x: 20,y: 20 } } };
  input.spawning.requests = [...input.spawning.requests,request];
  input.spawning.cash.homeEnergy += 50;
  input.competingBirths = [request.id];
  const project = createStartupHomeProject(input);
  project.advance(5);
  const restored = createStartupHomeProject(input,JSON.parse(JSON.stringify(project.checkpoint())));
  restored.advance(31);
  const result = restored.result();
  expect(result.spawning.births[0]).toMatchObject({ request: 'local',startAt: 0,cost: 50 });
  expect(result.spawning.cash.birthEnergy).toBe(150);
  expect(result.competingBirthEnergy).toBe(50);
  expect(result.sources.reduce((sum,source) => sum+source.projectReturn.birthEnergy,0)).toBe(100);
  expect(() => createStartupHomeProject({ ...input,competingBirths: [] })).toThrow('Unowned or shared');
});

test('a competing native intent protects its exit from the first observed spawning tick',() => {
  const exit = { room: 'W0N1',x: 12,y: 25 };
  const request = { id: 'local',name: 'local',owner: 'local',room: exit.room,body: ['move'] as ['move'],
    priority: -100,readyAt: 5,expiresAt: 20,placement: { spawn: 'spawn',exit } };
  const births = [{ request: request.id,spawn: 'spawn',startAt: 5,activeAt: 8,cost: 50 }];
  const protects = createPlannedExitGuard([request],new Set([request.id]));
  expect([5,6,7,8].map(tick => protects('courier',exit,births,tick))).toEqual([false,true,true,false]);
});

test('bounded dispatch gives miners and couriers alternating first visits', () => {
  const roster = [
    { name: 'a-miner',role: 'miner' as const,activeAt: 0,expiresAt: 20 },
    { name: 'b-courier',role: 'courier' as const,request: 'b',activeAt: 0,expiresAt: 20 },
    { name: 'c-courier',role: 'courier' as const,request: 'c',activeAt: 0,expiresAt: 20 },
  ];
  expect(projectCourierDispatch(roster,null,[1,1,1,1],20).map(frame => frame.requests)).toEqual([[],['b'],[],['c']]);
});
