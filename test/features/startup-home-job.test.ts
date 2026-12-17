import { createHomeJobStore } from '../../src/features/remotes/startup/planning/home-job-store';
import { createJointForecast } from '../../src/app/remotes/startup/economic/joint-forecast';
import { expect,test,vi } from 'vitest';
import * as wire from '../../src/features/remotes/startup/planning/home-job-input';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createSharedStartupPlanningJob } from '../../src/features/remotes/startup/planning/home-job';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import { startupHomeBirthInput } from '../fixtures/startup-home';

test('shared home planning resumes from detached state and fences stale or expired work',() => {
  let memory = {};
  const state = createMemoryPort(() => memory),input = startupHomeBirthInput();
  const expected = createStartupHomeProject(input);
  expected.advance(31);
  const planner = createSharedStartupPlanningJob(state,'W0N1');
  const context = { binding: 'opening',observedAt: 10,expiresAt: 20 };
  expect(planner.start(0,context,input)).toEqual({ status: 'saved',revision: 1 });
  input.spawning.cash.homeEnergy = 0;
  const command = { revision: 1,tick: 11,binding: context.binding };
  expect(planner.advance(command,8,() => false)).toEqual({ status: 'deferred',reason: 'admission' });
  expect(planner.advance(command,8)).toMatchObject({ status: 'advanced',through: 8 });
  memory = JSON.parse(JSON.stringify(memory));
  const restored = createSharedStartupPlanningJob(state,'W0N1');
  expect(restored.result({ ...command,revision: 2 })).toBeUndefined();
  expect(restored.advance(command,23)).toEqual({ status: 'deferred',reason: 'conflict' });
  expect(restored.advance({ ...command,revision: 2,binding: 'different' },23)).toEqual({ status: 'deferred',reason: 'binding' });
  expect(restored.advance({ ...command,revision: 2,tick: 21 },23)).toEqual({ status: 'deferred',reason: 'expired' });
  expect(restored.advance({ ...command,revision: 2,tick: 12 },23)).toMatchObject({ status: 'complete',through: 31 });
  expect(restored.result({ ...command,revision: 3,tick: 12 })).toEqual(expected.result());
  expect(restored.withdraw({ ...command,revision: 2,tick: 21 })).toBe(false);
  expect(restored.withdraw({ ...command,revision: 3,tick: 21 })).toBe(true);
  expect(restored.read()).toMatchObject({ revision: 4,job: null });
});

test('the joint forecast stops at the first birth and releases only its own revision',() => {
  const memory = {},state = createMemoryPort(() => memory);
  const input = startupHomeBirthInput(),source = input.sources[0]!.id;
  input.spawning.requests = input.spawning.requests.map(request => ({ ...request,readyAt: 4 }));
  const planner = createSharedStartupPlanningJob(state,input.spawning.room);
  const forecast = createJointForecast(planner,input,source,10,'joint');
  if (!forecast) throw new Error('Expected a future birth');
  expect(forecast.deadline).toBe(14);
  expect(forecast.open(11,() => true)).toMatchObject({ status: 'saved',revision: 1 });
  expect(forecast.advance(planner,11,8,() => true)).toEqual({ status: 'deferred',reason: 'admission' });
  const restored = createSharedStartupPlanningJob(state,input.spawning.room);
  expect(forecast.advance(restored,12,8,() => true)).toMatchObject({ status: 'advanced',through: 8 });
  expect(forecast.advance(restored,14,23,() => true)).toEqual({ status: 'deferred',reason: 'expired' });
  expect(forecast.result(restored,14)).toBeUndefined();
  expect(forecast.withdraw(restored,14)).toBe(true);
  expect(forecast.withdraw(restored,14)).toBe(false);
  expect(restored.read()).toMatchObject({ revision: 3,job: null });
});
test('a competing revision discards speculative warm progress',() => {
  const state = createMemoryPort(() => memory),memory = {};
  const first = createSharedStartupPlanningJob(state,'W0N1'),other = createSharedStartupPlanningJob(state,'W0N1');
  const input = startupHomeBirthInput(),expected = createStartupHomeProject(input);
  expected.advance(31);
  const command = { revision: 1,tick: 11,binding: 'shared' };
  expect(first.start(0,{ binding: command.binding,observedAt: 10,expiresAt: 20 },input).status).toBe('saved');
  let checks = 0;
  expect(first.advance(command,8,() => {
    if (++checks === 3) expect(other.advance(command,3)).toMatchObject({ status: 'advanced',through: 3 });
    return true;
  })).toEqual({ status: 'deferred',reason: 'conflict' });
  expect(first.advance({ ...command,revision: 2,tick: 12 },28)).toMatchObject({ status: 'complete',through: 31 });
  expect(first.result({ ...command,revision: 3,tick: 12 })).toEqual(expected.result());
});


test('a cold recovery that exhausts admission retains the unadvanced continuation',() => {
  const memory = {},state = createMemoryPort(() => memory);
  const context = { binding: 'opening',observedAt: 10,expiresAt: 20 };
  expect(createSharedStartupPlanningJob(state,'W0N1').start(0,context,startupHomeBirthInput()).status).toBe('saved');
  const restored = createSharedStartupPlanningJob(state,'W0N1');
  const decode = vi.spyOn(wire,'decodeHomeJobInput');
  try {
    let checks = 0;
    const command = { revision: 1,tick: 11,binding: context.binding };
    expect(restored.advance(command,8,() => ++checks === 1)).toEqual({ status: 'deferred',reason: 'admission' });
    expect(restored.read()).toMatchObject({ revision: 1,job: { checkpoint: { tick: 0 } } });
    checks = 0;
    expect(restored.advance({ ...command,tick: 12 },8,() => ++checks === 1)).toEqual({ status: 'deferred',reason: 'admission' });
    expect(restored.read()).toMatchObject({ revision: 1,job: { checkpoint: { tick: 0 } } });
    expect(restored.advance({ ...command,tick: 13 },8)).toMatchObject({ status: 'advanced',through: 8 });
    expect(decode).toHaveBeenCalledTimes(1);
  } finally { decode.mockRestore(); }
});

test('staged opening publishes only a complete checkpoint and fences stale or expired attempts',() => {
  const memory = {},state = createMemoryPort(() => memory);
  const planner = createSharedStartupPlanningJob(state,'W0N1');
  const context = { binding: 'opening',observedAt: 10,expiresAt: 15 };
  const input = startupHomeBirthInput();
  const open = planner.beginStart(0,context,input);
  const stale = planner.beginStart(0,context,input);
  let checks = 0;
  expect(open(10,() => ++checks === 1)).toEqual({ status: 'deferred',reason: 'admission' });
  expect(planner.read()).toEqual({ revision: 0,clock: 0,job: null });
  expect(open(11)).toEqual({ status: 'saved',revision: 1 });
  expect(planner.read()).toMatchObject({ clock: 11,job: { observedAt: 10,checkpoint: { tick: 0 } } });
  expect(stale(12)).toEqual({ status: 'deferred',reason: 'conflict' });
  expect(planner.beginStart(1,{ ...context,observedAt: 12 },input)(16)).toEqual({ status: 'deferred',reason: 'expired' });
});

test('a shared home opens one admitted stage at a time from the detached two-source input',() => {
  const memory = {},state = createMemoryPort(() => memory);
  const planner = createSharedStartupPlanningJob(state,'W0N1'),input = startupHomeBirthInput();
  const expected = createStartupHomeProject(input);
  expected.advance(31);
  const context = { binding: 'sliced-opening',observedAt: 10,expiresAt: 30 };
  const open = planner.beginStart(0,context,input);
  let openedAt: number | undefined;
  for (let tick = 10; tick < context.expiresAt; tick++) {
    let calls = 0;
    const result = open(tick,() => calls++ === 0);
    if (result.status === 'saved') {
      openedAt = tick;
      break;
    }
    expect(result).toEqual({ status: 'deferred',reason: 'admission' });
    expect(planner.read()).toEqual({ revision: 0,clock: 0,job: null });
    input.spawning.cash.homeEnergy = 0;
  }
  expect(openedAt).toBeDefined();
  const command = { revision: 1,tick: openedAt!+1,binding: context.binding };
  expect(planner.advance(command,31)).toMatchObject({ status: 'complete',through: 31 });
  expect(planner.result({ ...command,revision: 2 })).toEqual(expected.result());
});

test('shared planning enforces the exact encoded record limit when input is reused',() => {
  const memory = {},store = createHomeJobStore(createMemoryPort(() => memory),'W0N1');
  const checkpoint = createStartupHomeProject(startupHomeBirthInput()).checkpoint();
  const job = { binding: 'budget',observedAt: 1,expiresAt: 10,input: '',checkpoint };
  const overhead = JSON.stringify({ revision: 1,clock: 1,job }).length;
  const remaining = 262144-overhead;
  job.input = '"'.repeat(Math.floor(remaining/2))+'x'.repeat(remaining%2);
  expect(JSON.stringify({ revision: 1,clock: 1,job }).length).toBe(262144);
  expect(store.save(0,1,job)).toBe('saved');
  expect(store.save(1,2,{ ...job,binding: job.binding+'x' })).toBe('capacity');
  expect(store.read()).toMatchObject({ revision: 1,clock: 1 });
});
