import { afterEach,expect,test,vi } from 'vitest';
import { createRefillCalendarHandoff } from '../../../src/app/remotes/startup/household/refill-calendar-handoff';
import { witnessedIncumbentRefillPayment,witnessedRefillCalendar } from '../../../src/app/remotes/startup/economic/refill-witness';
import { createMemoryPort } from '../../../src/adapters/screeps/memory';
import { createLogisticsRequests } from '../../../src/features/logistics/request-store';
import { haulingOwner } from '../../../src/features/logistics/identity';
import { logisticsPool } from '../../../src/capabilities/logistics/request';
import { startupHomeHouseholdInput } from '../../fixtures/startup-home';
import type { NativeStartupProjectionOptions,NativeStartupQuote } from '../../../src/app/remotes/startup/projection/model';
import type { EconomicExecutionContext } from '../../../src/app/remotes/startup/economic/context';

const home = 'W0N1', epoch = 100;
const birth = { request: 'house',spawn: 'spawn',startAt: 0,activeAt: 6,cost: 100 };
const trip = { id: 'refill',request: 'house',destination: 'spawn',pickupAt: 8,loadedTicks: 2,returnTicks: 0,energy: 50,birth };
afterEach(() => vi.unstubAllGlobals());

test('a published exact queue entry exposes its calendar only with the same observation, stock and remote ordering',() => {
  const { spawning } = startupHomeHouseholdInput(), carrier = spawning.requests[0]!;
  const handoff = createRefillCalendarHandoff();
  const offer = { observedAt: epoch,endpoint: 'bank',endpointEnergy: 64,opening: { ...spawning,requests: [] },carrier,
    purchase: { ...birth,startAt: 12 },trips: [trip] };
  const queued = [{ ...carrier,readyAt: epoch,expiresAt: epoch+30 }];
  const quote = { observedAt: epoch,plan: { home },facts: { endpoint: { id: 'bank',energy: 64 },
    stock: { availableEnergy: 164,availableSpawnEnergy: 100,spawnCapacity: 100 } } } as NativeStartupQuote;
  const options = { horizon: 40,births: [{ request: { readyAt: 15 } }] } as unknown as NativeStartupProjectionOptions;
  handoff.publish(offer,queued[0]!);
  expect(handoff.read(quote,options,queued)?.schedule.redistribution).toEqual({ horizon: 40,trips: [trip] });
  expect(handoff.read({ ...quote,observedAt: epoch+1 },options,queued)).toBeUndefined();
  expect(handoff.read(quote,options,[{ ...queued[0]!,priority: 1 }])).toBeUndefined();
  options.births[0]!.request.readyAt = 12;
  expect(handoff.read(quote,options,queued)).toBeUndefined();
});

test('only a confirmed delivery by the correctly paid distributor unlocks the quoted calendar',() => {
  const input = startupHomeHouseholdInput(),state = createMemoryPort(() => root),root = {};
  vi.stubGlobal('Game',{ time: 112,creeps: { house: { id: 'unit' } } });
  const current = { quote: { plan: { endpoint: { id: 'bank' } } },
    query: { observedAt: epoch,input: { household: { ...input.household!,redistribution: { horizon: 30,trips: [trip] } },
      project: { spawning: input.spawning,workers: [] },couriers: [] } },
    births: [{ request: 'house',startAt: epoch,activeAt: epoch+6,owner: 'house',home,body: ['carry','move'] }],
  } as unknown as EconomicExecutionContext;
  const queue = createLogisticsRequests(state,home),owner = haulingOwner(home);
  queue.submit({ id: 'r',owner,source: 'bank',sink: 'spawn',resource: 'energy',quantity: 150,priority: 0,expiresAt: 150 },epoch);
  expect(witnessedRefillCalendar(state,current,[birth])).toBe(false);
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','other','scope','111'),amount: 50 },112,111);
  expect(witnessedRefillCalendar(state,current,[birth])).toBe(false);
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','unit','scope','111'),amount: 50 },112,111);
  expect(witnessedRefillCalendar(state,current,[birth])).toBe(true);
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','unit','scope','110'),amount: 20 },112,110);
  expect(witnessedRefillCalendar(state,current,[birth])).toBe(false);
  current.births[0]!.activeAt++;
  expect(witnessedRefillCalendar(state,current,[birth])).toBe(false);
});

test('a prior guarded payment covers its own receipt window while a later payment requires exact settled credits',() => {
  const root = {},state = createMemoryPort(() => root),input = startupHomeHouseholdInput();
  const current = { quote: { plan: { endpoint: { id: 'bank' } } },query: {
    observedAt: epoch,tick: 105,input: { project: { spawning: input.spawning,workers: [{ request: 'first' }] },couriers: [{ request: 'second' }],
      household: { ...input.household!,incumbentRefillers: [{ name: 'house',unit: 'unit',body: ['carry','move'],expiresAt: 30 }],
        redistribution: { horizon: 30,trips: [
          { ...trip,birth: undefined,pickupAt: 1,loadedTicks: 1 },
          { ...trip,id: 'later',birth: undefined,pickupAt: 8,loadedTicks: 0 },
        ] } } },
  } } as unknown as EconomicExecutionContext;
  const births = [{ ...birth,request: 'first',startAt: 5 },{ ...birth,request: 'second',startAt: 10 }];
  const queue = createLogisticsRequests(state,home),owner = haulingOwner(home);
  queue.submit({ id: 'r',owner,source: 'bank',sink: 'spawn',resource: 'energy',quantity: 200,priority: 0,expiresAt: 150 },epoch);
  expect(witnessedIncumbentRefillPayment(state,current,births)).toBe(false);
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','unit','scope','103'),amount: 50 },104,103);
  expect(witnessedIncumbentRefillPayment(state,current,births)).toBe(true);
  current.query.tick = 110;
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','other','scope','109'),amount: 50 },110,109);
  expect(witnessedIncumbentRefillPayment(state,current,births)).toBe(false);
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','unit','scope','109'),amount: 50 },110,109);
  expect(witnessedIncumbentRefillPayment(state,current,births)).toBe(true);
  queue.confirm(owner,'r',{ id: logisticsPool('attempt','unit','duplicate','109'),amount: 50 },110,109);
  expect(witnessedIncumbentRefillPayment(state,current,births)).toBe(false);
});
