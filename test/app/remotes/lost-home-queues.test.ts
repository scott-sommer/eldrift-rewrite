import { expect, test } from 'vitest';
import { startupFixture } from '../../fixtures/remote-startup';
import { createSpawnQueue } from '../../../src/features/population/spawn-queue';
import { retireLostRemoteHomes } from '../../../src/app/remotes/fleet/lost-homes';
import { createRemoteAssignmentStore } from '../../../src/features/remotes/assignment-store';

test('only visible loss clears matching fleet requests, preserving other owners',() => {
  const { state,courier } = startupFixture(), room = 'W0N1';
  const queue = createSpawnQueue(state,room);
  const request = { room,body: ['move'] as ['move'],priority: 0,readyAt: 1,expiresAt: 200 };
  queue.submit({ ...request,id: 'fleet',name: 'fleet',owner: courier.owner });
  queue.submit({ ...request,id: 'local',name: 'local',owner: 'local' });
  retireLostRemoteHomes(state,[],2);
  expect(queue.list().map(row => row.id)).toEqual(['fleet','local']);
  retireLostRemoteHomes(state,[{ name: room,controller: { my: false } as StructureController }],2);
  expect(queue.list().map(row => row.id)).toEqual(['local']);
  retireLostRemoteHomes(state,[{ name: room,controller: { my: false } as StructureController }],2);
  expect(queue.list().map(row => row.id)).toEqual(['local']);
});

test('visible loss retires the old generation and leaves other homes leased while the alternate acquires',() => {
  const { state } = startupFixture();
  const leases = createRemoteAssignmentStore(state);
  const plan = { room: 'E0N1',sources: ['remote-source'],reserve: null,infrastructure: null };
  const reconcile = (home: string,plans: typeof plan[],tick: number) =>
    leases.reconcile({ home,plans,tick,lifetime: 200,expectedRevision: leases.read().revision });
  const old = reconcile('W0N1',[plan],2);
  expect(old.status).toBe('applied');
  expect(reconcile('W0N2',[{ ...plan,room: 'W0N3',sources: ['other'] }],2).status).toBe('applied');
  const other = leases.owner('W0N3',2);
  expect(reconcile('E1N1',[plan],3).status).toBe('conflict');
  retireLostRemoteHomes(state,[],3);
  expect(leases.owner('E0N1',3)?.home).toBe('W0N1');
  retireLostRemoteHomes(state,[{ name: 'W0N1',controller: { my: false } as StructureController }],3);
  expect(leases.owner('E0N1',3)).toBeUndefined();
  expect(reconcile('E1N1',[plan],3).status).toBe('applied');
  expect(leases.owner('E0N1',3)?.home).toBe('E1N1');
  expect(leases.owner('W0N3',3)).toEqual(other);
  if (old.status === 'applied') expect(leases.permits('W0N1','E0N1',old.assignments[0]!.generation,3)).toBe(false);
});
