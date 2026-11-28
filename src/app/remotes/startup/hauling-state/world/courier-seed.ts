import { taskSchema } from '../../../../../persistence/tasks/schema';
import { haulingDefinitions } from '../opening';
import { withinRange } from '../../../../../capabilities/movement/path-model';
import { stateKey } from '../../../../../persistence/state-key';
import { logisticsQueueSchema } from '../../../../../features/logistics/request-schema';
import { peekState } from '../../../../../persistence/versioned-state';
import { createPaidRecoveryForecastState } from '../../recovery-observation/seed';
import { createPaidHaulingForecastState } from '../seed';
import { seedHaulingRecord } from '../private-state';
import type { PrivateHaulingRecord } from '../private-state';
import type { HomeHaulingInput } from './model';

export function seedHomeCouriers(home: HomeHaulingInput,checkpoint?: readonly PrivateHaulingRecord[]) {
  const productive = home.sources.flatMap(source => source.couriers.map(courier =>
    ({ source: source.plan.source,room: source.plan.room,opening: courier.opening })));
  const captures = (home.recovery ?? []).map(value => value.capture);
  for (const capture of captures) validateBody(home,capture);
  const seed = createPaidHaulingForecastState(home.home,home.observedAt,productive,[...home.claims.owned,...home.claims.external],checkpoint);
  if (!captures.length) return seed;
  const recovery = createPaidRecoveryForecastState(home.home,home.observedAt,captures,[]);
  const workers = [...seed.workers,...recovery.workers];
  if (workers.length > 64 || new Set(workers.map(worker => worker.name)).size !== workers.length
    || new Set(workers.map(worker => worker.unit)).size !== workers.length) throw new Error('Duplicate or excessive home courier roster');
  if (checkpoint) {
    for (const worker of recovery.workers) {
      if (!peekState(seed.state,stateKey('tasks',worker.name),taskSchema(worker.name,haulingDefinitions))) throw new Error('Missing private recovery tasks');
    }
  } else mergeRecoveryState(seed,recovery);
  return { ...seed,workers };
}

function mergeRecoveryState(seed: ReturnType<typeof createPaidHaulingForecastState>,recovery: ReturnType<typeof createPaidRecoveryForecastState>): void {
  const key = stateKey('logistics-requests',seed.home);
  const records = [seed.state,recovery.state].flatMap(state => peekState(state,key,logisticsQueueSchema)!.records);
  seedHaulingRecord(seed.state,key,logisticsQueueSchema,{ records });
  for (const { key,value } of recovery.state.checkpoint()) {
    if (key !== stateKey('logistics-requests',seed.home) && key !== 'quantity-reservations/empire') seed.state.write(key,value);
  }
}

function validateBody(home: HomeHaulingInput,capture: NonNullable<HomeHaulingInput['recovery']>[number]['capture']): void {
  const body = home.bodies.find(body => body.name === capture.name);
  const worker = home.workers.find(worker => worker.name === capture.name);
  if (!body || !worker || body.unit !== capture.unit || worker.spawning) throw new Error('Missing captured recovery body');
  if (body.inventory.energy !== capture.energy || body.inventory.capacity !== capture.capacity
    || worker.owner !== capture.context.paid.owner) throw new Error('Captured recovery inventory mismatch');
  validatePose(home.observedAt,worker,capture);
}

function validatePose(tick: number,worker: HomeHaulingInput['workers'][number],capture: NonNullable<HomeHaulingInput['recovery']>[number]['capture']): void {
  if (!withinRange(worker.position,capture.position,0) || worker.fatigue !== capture.fatigue
    || tick+(worker.ticksToLive ?? 0) !== capture.expiresAt) throw new Error('Captured recovery pose or lifetime mismatch');
}
