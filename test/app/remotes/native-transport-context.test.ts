import { createLogisticsRequests } from '../../../src/features/logistics/request-store';
import { submitHaulingTask } from '../../../src/app/submit-hauling-task';
import { createQuantityReservations } from '../../../src/persistence/quantities/store';
import { transportService } from '../../../src/app/remotes/transport-service';
import { afterEach, expect, test, vi } from 'vitest';
import { createMemoryPort } from '../../../src/adapters/screeps/memory';
import { createIntelStore } from '../../../src/features/intel/store';
import { createRemoteAssignmentStore } from '../../../src/features/remotes/assignment-store';
import { remoteAssignmentDemands } from '../../../src/features/remotes/assignment-demand';
import { createNativeRemoteTransportContext } from '../../../src/app/remotes/native-transport-context';
import { createNativeRemoteTransportCycle } from '../../../src/app/remotes/native-transport-cycle';
import type { createNativeDispatch } from '../../../src/app/native-dispatch';
import { intelSummary } from '../../fixtures/intel-summary';
afterEach(() => vi.unstubAllGlobals());
function fixture() {
  const root = {}, state = createMemoryPort(() => root), store = createRemoteAssignmentStore(state), intel = createIntelStore(state);
  for (const room of ['W0N1','E0N1']) intel.observeSummary({ ...intelSummary(10,room),structures: [],units: [],controller: null });
  store.reconcile({ home: 'W0N1',tick: 10,lifetime: 100,expectedRevision: 0,plans: [{ room: 'E0N1',sources: ['source'],reserve: null,infrastructure: null }] });
  const demand = remoteAssignmentDemands(store.read().assignments[0]!,10)[0]!;
  if (demand.kind !== 'mine') throw new Error('Expected mine');
  const container = (id: string,energy: number) => ({ id,structureType: 'container',pos: { roomName: 'E0N1',x: 9,y: 10 },store: { energy } });
  const first = container('first',10), second = container('second',100);
  vi.stubGlobal('STRUCTURE_CONTAINER','container'); vi.stubGlobal('LOOK_STRUCTURES','structure'); vi.stubGlobal('FIND_STRUCTURES',1); vi.stubGlobal('FIND_DROPPED_RESOURCES',2); vi.stubGlobal('RESOURCE_ENERGY','energy'); vi.stubGlobal('ERR_NO_PATH',-2);
  vi.stubGlobal('Game',{ time: 10,rooms: { W0N1: { controller: { my: true } },E0N1: { find: (kind: number) => kind === 1 ? [first,second] : [],lookForAt: (_kind: string,x: number,y: number) => [first,second].filter(item => item.pos.x === x && item.pos.y === y) } },
    getObjectById: (id: string) => id === 'first' ? first : second,
    map: { getRoomStatus: () => ({ status: 'normal' }),findRoute: (origin: string,target: string) => origin === target ? [] : [{ room: target,exit: 3 }] } });
  const dispatch = { activate: vi.fn(),movement: { move: vi.fn() } } as unknown as ReturnType<typeof createNativeDispatch>;
  const options = { maximumRooms: 8,minimumBatch: 10,requestLifetime: 50,guard: () => true,
    policy: (_home: string,username: string) => ({ mode: 'known-safe' as const,username,allies: [],blockedRooms: [],avoidUntil: {},allowKeeper: false,
      maximumAge: 20,maximumRooms: 64,unknownCost: 8,staleCost: 4,keeperCost: 25 }) };
  const binding = { home: 'W0N1',owner: 'hauler' };
  const creep = { my: true,spawning: false,memory: { population: { home: 'W0N1',owner: 'other' } },owner: { username: 'bot' },pos: { roomName: 'W0N1' } } as Creep;
  return { root,state,dispatch,options,binding,creep,demand,first,second };
}
test('a trip retains its valid source container when another candidate ranks higher', () => {
  const f = fixture(), context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,f.options);
  expect(context.source(f.creep,f.demand)?.endpoint?.id).toBe('second');
  const scan = vi.spyOn(Game.rooms.E0N1!,'find'); scan.mockClear();
  const request = { id: 'trip',owner: context.owner(f.demand),source: 'first',sink: 'home',resource: 'energy',quantity: 10,priority: 0,expiresAt: 50 };
  scan.mockImplementation(() => { throw new Error('Existing trip must not discover alternatives'); });
  expect(context.approach(f.creep,f.demand)?.visible).toBe(true);
  expect(context.route(f.creep,request,'collect')?.allowedRooms).toEqual(['W0N1','E0N1']);
  expect(scan).not.toHaveBeenCalled();
  f.first.pos.x = 1; expect(context.route(f.creep,request,'collect')).toBeUndefined();
});
test('transport actor ownership is checked before task state reads', () => {
  const f = fixture(), cycle = createNativeRemoteTransportCycle(f.state,f.dispatch,f.binding,f.options);
  const read = vi.spyOn(f.state,'read'), before = JSON.stringify(f.root);
  cycle.run(f.creep,f.demand); expect(read).not.toHaveBeenCalled(); expect(JSON.stringify(f.root)).toBe(before);
});

test('selected transport uses only its quoted container and refuses changed request geometry or sink',() => {
  const f = fixture(); f.second.pos.x = 10; f.second.pos.y = 9;
  const service = { station: { room: 'E0N1',x: 9,y: 10 },collection: { room: 'E0N1',x: 8,y: 10 },deposit: { room: 'W0N1',x: 1,y: 1 },endpoint: 'home' };
  const context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,{ ...f.options,service });
  const scan = vi.spyOn(Game.rooms.E0N1!,'find'), look = vi.spyOn(Game.rooms.E0N1!,'lookForAt');
  expect(context.source(f.creep,f.demand)?.endpoint).toBeUndefined();
  expect(look).not.toHaveBeenCalled();
  Object.assign(f.creep.pos,{ roomName: 'E0N1',x: 8,y: 10 });
  expect(context.source(f.creep,f.demand)?.endpoint?.id).toBe('first');
  expect(look).toHaveBeenCalledWith(LOOK_STRUCTURES,9,10);
  expect(scan).not.toHaveBeenCalled();
  const request = { id: 'fixed-trip',owner: context.owner(f.demand),source: 'first',sink: 'home',resource: 'energy',quantity: 10,priority: 0,expiresAt: 50,service: transportService(service) };
  expect(context.route(f.creep,request,'collect')).toBeDefined();
  expect(context.authority({ ...request,sink: 'alternate' })).toBeUndefined();
  f.first.pos.x = 8; expect(context.route(f.creep,request,'collect')).toBeUndefined(); f.first.pos.x = 9;
  request.service.collection.x--; expect(context.authority(request)).toBeUndefined();
  f.first.pos.x = 8; expect(context.source(f.creep,f.demand)?.endpoint).toBeUndefined();
});

test('selected home sink rechecks room ownership, banking policy and current capacity',() => {
  const f = fixture(), service = { station: { room: 'E0N1',x: 9,y: 10 },collection: { room: 'E0N1',x: 8,y: 10 },
    deposit: { room: 'W0N1',x: 1,y: 1 },endpoint: 'home' };
  const sink = { id: 'home',structureType: 'storage',my: true,pos: { roomName: 'W0N1' },
    isActive: () => true,store: { getFreeCapacity: () => 100 } };
  const home = { name: 'W0N1',controller: { my: true },find: () => { throw new Error('Selected endpoint must not rank alternatives'); } };
  vi.stubGlobal('Game',{ ...Game,rooms: { ...Game.rooms,W0N1: home },getObjectById: () => sink });
  let resourceAllowed = true, sinkAllowed = true;
  const context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,{ ...f.options,service,
    banking: { terminalReserve: 0,acceptsResource: () => resourceAllowed,acceptsSink: () => sinkAllowed } });
  expect(context.sinks()).toEqual([sink]);
  resourceAllowed = false; expect(context.sinks()).toEqual([]);
  resourceAllowed = true; sinkAllowed = false; expect(context.sinks()).toEqual([]);
  sinkAllowed = true; home.controller.my = false; expect(context.sinks()).toEqual([]);
  home.controller.my = true; sink.store.getFreeCapacity = () => 0; expect(context.sinks()).toEqual([]);
});

test('courier diagnostics identify a real budget refusal without initializing work or dispatching',() => {
  const f = fixture(), rows: string[] = [];
  const creep = { ...f.creep,id: 'unit',name: 'courier',store: { getUsedCapacity: () => 0 },
    memory: { population: { home: f.binding.home,owner: f.binding.owner } } } as unknown as Creep;
  const before = JSON.stringify(f.root);
  const cycle = createNativeRemoteTransportCycle(f.state,f.dispatch,f.binding,{ ...f.options,guard: () => false,
    trace: (unit,phase) => rows.push(unit+':'+phase) });
  cycle.run(creep);
  expect(rows).toContain('courier:transport:head:end');
  expect(rows).toContain('courier:transport:bank:end');
  expect(rows).toContain('courier:transport:run:denied');
  expect(f.dispatch.activate).not.toHaveBeenCalled();
  expect(JSON.stringify(f.root)).toBe(before);
});

test('approach and existing collection still refuse changed controller safety, leases and budget',() => {
  const f = fixture(), context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,f.options);
  const request = { id: 'trip',owner: context.owner(f.demand),source: 'first',sink: 'home',resource: 'energy',quantity: 10,priority: 0,expiresAt: 50 };
  expect(context.route(f.creep,request,'collect')).toBeDefined();
  createIntelStore(f.state).observeSummary({ ...intelSummary(10,'E0N1'),structures: [],units: [],
    controller: { id: 'controller',x: 25,y: 25,level: 1,owned: false,owner: 'hostile',reservation: null } });
  expect(context.approach(f.creep,f.demand)).toBeUndefined();
  expect(context.route(f.creep,request,'collect')).toBeUndefined();
  const denied = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,{ ...f.options,guard: () => false });
  expect(denied.approach(f.creep,f.demand)).toBeUndefined();
  const assignments = createRemoteAssignmentStore(f.state);
  assignments.reconcile({ home: 'W0N1',tick: 10,lifetime: 100,expectedRevision: assignments.read().revision,plans: [] });
  expect(context.authority(request)).toBeUndefined();
});

function assignedTrip(guard: () => boolean) {
  const f = fixture(), options = { ...f.options,guard };
  const context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,options);
  const cycle = createNativeRemoteTransportCycle(f.state,f.dispatch,f.binding,options);
  const request = { id: 'existing',owner: context.owner(f.demand),source: 'first',sink: 'home',resource: 'energy',quantity: 10,priority: 0,expiresAt: 50 };
  const creep = { ...f.creep,id: 'unit',name: 'courier',store: { getUsedCapacity: () => 0 },
    memory: { population: { home: f.binding.home,owner: f.binding.owner } } } as unknown as Creep;
  expect(submitHaulingTask(f.state,cycle.definitions,{ home: f.binding.home,name: creep.name,unitId: creep.id,request,tick: 10,
    phase: 'collect',maximum: 10,sinkRoom: f.binding.home,available: { sourceStock: 10,sinkFree: 100,sinkPool: 'home-capacity' } })).toBe(true);
  Object.assign(Game.rooms.W0N1!,{ storage: { pos: { roomName: 'W0N1',x: 5,y: 5 } } });
  return { ...f,cycle,request,creep };
}
test('a guard exhausted inside collection routing preserves the trip and request without dispatch',() => {
  let available = true; const f = assignedTrip(() => available), before = JSON.stringify(f.root);
  vi.spyOn(Game.map,'findRoute').mockImplementation((_origin,_target,options) => {
    available = false; options?.routeCallback?.('W1N1','W0N1'); return [{ room: 'E0N1',exit: 3 }];
  });
  f.cycle.run(f.creep,f.demand);
  expect(JSON.stringify(f.root)).toBe(before); expect(f.dispatch.activate).not.toHaveBeenCalled();
  expect(f.dispatch.movement.move).not.toHaveBeenCalled();
});
test('an unsafe collection room with available budget still cancels the trip and retreats',() => {
  const f = assignedTrip(() => true);
  createIntelStore(f.state).observeSummary({ ...intelSummary(10,'E0N1'),structures: [],units: [],
    controller: { ...intelSummary(10,'E0N1').controller!,owned: false,owner: 'hostile' } });
  f.cycle.run(f.creep,f.demand);
  expect((f.state.read('tasks/courier') as { data: { queue: unknown[] } }).data.queue).toEqual([]);
  expect(createLogisticsRequests(f.state,f.binding.home).findPending(f.request.owner,f.request.id,10)).toBeUndefined();
  expect(createQuantityReservations(f.state).list(10)).toEqual([]);
  expect(f.dispatch.movement.move).toHaveBeenCalledTimes(1);
});

test('the immediate pickup reuses its own route while retaining guard, source and lease checks',() => {
  const f = fixture(), creep = { ...f.creep,id: 'courier' } as Creep;
  let available = true;
  const context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,{ ...f.options,guard: () => available });
  const request = { id: 'pickup',owner: context.owner(f.demand),source: 'first',sink: 'home',resource: 'energy',quantity: 10,priority: 0,expiresAt: 50 };
  const view = context.source(creep,f.demand)!;
  const nativeRoute = vi.spyOn(Game.map,'findRoute').mockClear();
  context.withCollectionApproach(creep,f.demand,view,() => {
    expect(context.route(creep,request,'collect')).toBe(view.route);
    expect(nativeRoute).not.toHaveBeenCalled();
    available = false;
    expect(context.route(creep,request,'collect')).toBeUndefined();
    available = true;
    f.first.pos.x = 1;
    expect(context.route(creep,request,'collect')).toBeUndefined();
    f.first.pos.x = 9;
  });
  expect(context.route(creep,request,'collect')).toEqual(view.route);
  expect(nativeRoute).toHaveBeenCalledOnce();
  const assignments = createRemoteAssignmentStore(f.state);
  assignments.reconcile({ home: 'W0N1',tick: 10,lifetime: 100,expectedRevision: assignments.read().revision,plans: [] });
  expect(context.withCollectionApproach(creep,f.demand,view,() => context.route(creep,request,'collect'))).toBeUndefined();
});

test('trip maintenance uses the resolved demand while dispatch still rejects a withdrawn lease',() => {
  const f = fixture(), context = createNativeRemoteTransportContext(f.state,f.dispatch,f.binding,f.options);
  const current = context.current(f.demand)!;
  const request = { id: 'trip',owner: context.owner(current),source: 'first',sink: 'home',resource: 'energy',quantity: 10,priority: 0,expiresAt: 50 };
  const read = vi.spyOn(f.state,'read');
  expect(context.matchesCurrentTrip(request,current)).toBe(true);
  expect(context.matchesCurrentTrip({ ...request,expiresAt: 10 },current)).toBe(false);
  expect(context.matchesCurrentTrip({ ...request,expiresAt: current.expiresAt+1 },current)).toBe(false);
  expect(context.matchesCurrentTrip({ ...request,owner: 'foreign-owner' },current)).toBe(false);
  expect(read).not.toHaveBeenCalled();
  const assignments = createRemoteAssignmentStore(f.state);
  assignments.reconcile({ home: 'W0N1',tick: 10,lifetime: 100,expectedRevision: assignments.read().revision,plans: [] });
  expect(context.route(f.creep,request,'deliver')).toBeUndefined();
});
