import { selectJointServicePlan } from '../../../src/app/remotes/startup/route-control/joint-service';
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

test('joint service guidance follows only the live goal from an observed route position',() => {
  const origin = { room: 'W0N1',x: 10,y: 10 },next = { ...origin,x: 11 },destination = { ...origin,x: 12 };
  const plan = { unit: 'courier',owner: 'remote',priority: 0,origin,path: [next,destination],weight: 1,recovery: 2 };
  expect(selectJointServicePlan([plan],origin,destination)).toEqual({ plan,index: 0 });
  expect(selectJointServicePlan([plan],next,destination)).toEqual({ plan,index: 1 });
  expect(selectJointServicePlan([plan],{ ...origin,y: 11 },destination)).toBeUndefined();
  expect(selectJointServicePlan([plan],origin,next)).toBeUndefined();
});
