import { quoteOrdinaryRefillTrips } from '../../../src/app/remotes/startup/household/ordinary-refill-trips';
import { expect, test } from 'vitest';
import { bindHomeMotion } from '../../../src/app/remotes/startup/projection/motion/home-assembly';
import { createStartupHomeProject } from '../../../src/capabilities/economy/startup/home/project';
import { startupHomeHouseholdInput } from '../../fixtures/startup-home';

function fixture() {
  const input = startupHomeHouseholdInput();
  const drafts = input.sources.map(({ project,container,containerCapacity,couriers,initial,motion }) => ({
    project: { ...project,spawning: structuredClone(input.spawning) },container,containerCapacity,couriers,motion,
    ...(initial ? { initial } : {}),household: structuredClone(input.household!),homeSink: input.sink,
  }));
  const bind = () => bindHomeMotion(drafts,['a','b'],10,input.sink.freeCapacity);
  return { drafts,bind };
}

test('two native source views carry one household calendar and one shared payment',() => {
  const { bind } = fixture(), result = bind();
  if (result.status !== 'captured') throw new Error(result.reason);
  expect(result.input.spawning.requests.map(request => request.id)).toEqual(['house']);
  expect(result.input.competingBirths).toBeUndefined();
  const project = createStartupHomeProject(result.input);
  project.advance(31);
  expect(project.result().household).toMatchObject({ birthEnergy: 100,refilledEnergy: 50,fulfilled: true });
});

test('assembly refuses conflicting calendars and missing exact household queue identities',() => {
  const { drafts,bind } = fixture(), household = drafts[0]!.household;
  drafts[1]!.household.endpointEnergy--;
  expect(bind()).toEqual({ status: 'deferred',reason: 'home-motion-economy' });
  drafts[1]!.household = household;
  for (const draft of drafts) draft.project.spawning.requests = [];
  expect(bind()).toEqual({ status: 'deferred',reason: 'home-motion-requests' });
});

test('ordinary refill calendars preserve each batch and refuse a fragmented deposit',() => {
  const identity = { unit: 'distro',source: 'bank',destination: 'spawn',epoch: 100 };
  const birth = { request: 'distributor',spawn: 'spawn',startAt: 0,activeAt: 9,cost: 150 };
  const pickup = { id: 'a',kind: 'withdraw' as const,source: 'bank',target: 'distro',issuedAt: 112,settledAt: 113,amount: 100 };
  const deposit = { id: 'b',kind: 'transfer' as const,source: 'distro',target: 'spawn',issuedAt: 116,settledAt: 117,amount: 100 };
  const trips = quoteOrdinaryRefillTrips([pickup,deposit],identity,birth);
  expect(trips).toMatchObject([{ request: 'distributor',destination: 'spawn',pickupAt: 12,loadedTicks: 3,returnTicks: 0,energy: 100 }]);
  expect(quoteOrdinaryRefillTrips([pickup,{ ...deposit,amount: 50 },{ ...deposit,id: 'c',issuedAt: 117,settledAt: 118,amount: 50 }],identity,birth)).toBeUndefined();
});