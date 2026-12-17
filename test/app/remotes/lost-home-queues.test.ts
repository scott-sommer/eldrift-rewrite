import { expect, test } from 'vitest';
import { startupFixture } from '../../fixtures/remote-startup';
import { createSpawnQueue } from '../../../src/features/population/spawn-queue';
import { clearLostRemoteFleetQueues } from '../../../src/app/remotes/fleet/lost-home-queues';

test('only visible loss clears matching fleet requests, preserving other owners',() => {
  const { state,courier } = startupFixture(), room = 'W0N1';
  const queue = createSpawnQueue(state,room);
  const request = { room,body: ['move'] as ['move'],priority: 0,readyAt: 1,expiresAt: 200 };
  queue.submit({ ...request,id: 'fleet',name: 'fleet',owner: courier.owner });
  queue.submit({ ...request,id: 'local',name: 'local',owner: 'local' });
  clearLostRemoteFleetQueues(state,[]);
  expect(queue.list().map(row => row.id)).toEqual(['fleet','local']);
  clearLostRemoteFleetQueues(state,[{ name: room,controller: { my: false } as StructureController }]);
  expect(queue.list().map(row => row.id)).toEqual(['local']);
  clearLostRemoteFleetQueues(state,[{ name: room,controller: { my: false } as StructureController }]);
  expect(queue.list().map(row => row.id)).toEqual(['local']);
});
