import { nextInboundStep } from '../../../src/app/remotes/startup/route-control/joint-route-traffic';
import { selectJointGuidance } from '../../../src/app/remotes/startup/route-control/joint-route-variants';
import { discoverHomeRecovery } from '../../../src/app/remotes/startup/home-observation/recovery';
import { createPaidCourierRouteStore } from '../../../src/features/remotes/startup/routes/store';
import { afterEach,expect,test,vi } from 'vitest';
import { paidRouteControlFixture as fixture } from '../../fixtures/paid-route-control';
afterEach(() => vi.unstubAllGlobals());
test('activation is non-spending and records a move request before shared dispatch, then observes physical progress',() => {
  const f = fixture(); expect(f.control.activate(f.context,f.compiled,0).status).toBe('ready');
  expect(f.control.follow(f.context,f.creep,f.command)).toEqual({ status: 'running' });
  expect(f.control.follow(f.context,f.creep,f.command).status).toBe('blocked'); expect(f.follow).toHaveBeenCalledOnce();
  f.at(101,13); const current = f.control.observe(f.context);
  expect(current).toMatchObject({ status: 'ready',route: { cursor: { index: 1,observedAt: 101 },program: { activatedAt: 100 } } });
  const records = (f.root as { eldrift: { records: object } }).eldrift.records;
  expect(Object.keys(records)).toEqual(['remoteStartupRoutes/W0N1','remoteRecoveryLineage/W0N1']);
});
test('stale activation, changed generation/topology, missing budget and unrequested drift defer without writes',() => {
  const f = fixture(); f.at(101,14);
  expect(f.control.activate(f.context,f.compiled,0)).toMatchObject({ status: 'deferred' }); expect(f.root).toEqual({});
  f.at(100,14); expect(f.control.activate(f.context,f.compiled,0).status).toBe('ready'); const before = JSON.stringify(f.root);
  f.topology('changed'); expect(f.control.observe(f.context)).toMatchObject({ reason: 'route-observation-topology' });
  f.topology('matrix-v1'); f.context.cohort.generation++;
  expect(f.control.observe(f.context)).toMatchObject({ reason: 'route-observation-context' }); f.context.cohort.generation--;
  expect(f.control.observe(f.context,() => false)).toMatchObject({ reason: 'budget' });
  f.at(101,13); expect(f.control.observe(f.context)).toMatchObject({ reason: 'route-physical-deviation' });
  expect(JSON.stringify(f.root)).toBe(before);
  const saved = f.state.read('remoteStartupRoutes/W0N1') as { data: unknown };
  f.state.write('remoteStartupRoutes/W0N1',{ owner: 'remotes',version: 3,data: saved.data }); const future = JSON.stringify(f.root);
  expect(f.control.current(f.context)).toMatchObject({ reason: 'route-state' }); expect(JSON.stringify(f.root)).toBe(future);
});

test('released productive route remains discoverable for its original live native body',() => {
  const f = fixture();
  expect(f.control.activate(f.context,f.compiled,0).status).toBe('ready');
  const store = createPaidCourierRouteStore(f.state,'W0N1');
  expect(store.release(f.context.paid.request,f.creep.id,101,store.read().revision)).toBe(true);
  vi.stubGlobal('Game',{ time: 101,creeps: { [f.context.paid.request]: f.creep } });
  const request = { home: 'W0N1',endpoint: 'bank',groups: [],requireActivated: true };
  const resolved = discoverHomeRecovery(f.state,request);
  expect(resolved.retainedRecovery).toMatchObject([{ historical: { program: { unit: f.creep.id },observedAt: 100 } }]);
  Game.creeps[f.context.paid.request] = { ...f.creep,id: 'replacement' } as unknown as Creep;
  expect(discoverHomeRecovery(f.state,request).retainedRecovery).toEqual([]);
});


test('joint guidance takes an approved exit bypass and retains it until that leg ends',() => {
  const origin = { room: 'W0N1',x: 10,y: 10 },blocked = { ...origin,x: 11 },destination = { ...origin,x: 12 };
  const bend = { ...blocked,y: 11 };
  const empty = { unit: 'courier',owner: 'remote',priority: 0,origin,path: [blocked,destination],weight: 1,recovery: 2 };
  const alternate = { ...empty,path: [bend,destination] };
  const route = { request: 'courier',approach: empty,empty,loaded: empty,exitDetour: { empty: alternate } };
  const no = () => false;
  const traffic = { spawnExit: (point: typeof origin) => point.x === 11 && point.y === 10,collection: no,occupied: no,household: no,inboundNext: () => undefined };
  const selected = selectJointGuidance(route,undefined,undefined,origin,destination,traffic);
  expect(selected).toEqual({ variant: 'exit-empty',plan: alternate,index: 0 });
  expect(selectJointGuidance(route,undefined,selected,bend,destination,{ ...traffic,spawnExit: no }))
    .toEqual({ variant: 'exit-empty',plan: alternate,index: 1 });
  expect(selectJointGuidance(route,undefined,selected,origin,blocked,traffic)).toBeUndefined();
});

test('joint guidance reconsiders exit protection after the depot departure rejoins the empty leg',() => {
  const origin = { room: 'W0N1',x: 10,y: 10 };
  const first = { ...origin,x: 11 },departure = { ...first,y: 9 },rejoin = { ...origin,x: 12 };
  const reserved = { ...origin,x: 13 },bypass = { ...reserved,y: 9 },goal = { ...origin,x: 14 };
  const empty = { unit: 'courier',owner: 'remote',priority: 0,origin,path: [first,rejoin,reserved,goal],weight: 0,recovery: 2 };
  const depotDetour = { ...empty,path: [departure,rejoin,reserved,goal] };
  const exit = { ...empty,path: [first,rejoin,bypass,goal] };
  const route = { request: 'courier',approach: empty,empty,loaded: empty,depotDetour,exitDetour: { empty: exit } };
  const no = () => false;
  const traffic = { spawnExit: (point: typeof origin) => point === reserved,collection: no,occupied: no,household: no,inboundNext: () => undefined };
  const prior = { variant: 'depot' as const,plan: depotDetour,index: 1 };
  expect(selectJointGuidance(route,undefined,prior,departure,goal,traffic)).toMatchObject({ variant: 'depot',index: 1 });
  expect(selectJointGuidance(route,undefined,prior,rejoin,goal,traffic)).toEqual({ variant: 'exit-empty',plan: exit,index: 2 });
});

test('a courier can see an inbound depot step before its peer submits movement',() => {
  const depot = { room: 'W0N1',x: 10,y: 10 },inbound = { ...depot,x: 11 };
  const origin = { ...depot,x: 12 },outside = { ...inbound,y: 9 };
  const loaded = { unit: 'peer',owner: 'remote',priority: 0,origin,path: [inbound,depot],weight: 1,recovery: 2 };
  const empty = { ...loaded,origin: depot,path: [inbound,origin] };
  const route = { request: 'peer',approach: empty,empty,loaded,depotArrival: { ...loaded,path: [outside,depot] } };
  expect(nextInboundStep({ route },inbound)).toEqual(depot);
  expect(nextInboundStep({ route,active: { variant: 'empty',plan: empty,index: 1 } },inbound)).toEqual(depot);
  expect(nextInboundStep({ route },outside)).toEqual(depot);
  expect(nextInboundStep({ route },depot)).toBeUndefined();
});
