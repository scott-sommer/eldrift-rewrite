import { replacementDue } from '../../capabilities/spawning/request';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { createKeeperAssignments } from '../../features/expeditions/keeper-assignments';
import type { KeeperAssignment,KeeperExtraction } from '../../features/expeditions/keeper-assignments';
import { createKeeperRecruitment } from '../../features/expeditions/keeper-recruitment';
import type { KeeperRecruitment } from '../../features/expeditions/keeper-recruitment';
import { createTransferJournal } from '../../features/logistics/transfer-journal';
import { createPowerAssignments,actorsOf } from '../../features/expeditions/power-assignments';
import type { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { keeperInside } from './shelter';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Queue = ReturnType<typeof createSpawnQueue>;
const roles = ['miner','hauler'] as const;

export function keeperWorkerRelief(state: StatePort,dispatch: Dispatch,plan: KeeperRecruitment,patrol: KeeperAssignment,queue: Queue) {
  const work = patrol.extraction, recruitment = plan.extraction;
  if (!work || !recruitment) return;
  for (const index of [0,1] as const) {
    const role = roles[index], order = recruitment.orders[index];
    const incumbent = Game.getObjectById(work[role] as Id<Creep>);
    if (!incumbent?.my) continue;
    if (incumbent.name === order.name) {
      stage(state,plan,work,index,order,incumbent);
      continue;
    }
    requestKeeperBirths(dispatch,queue,[order]);
    const successor = observedRecruit(order);
    if (successor && canHandoff(state,plan.home,work,incumbent,successor)) {
      createKeeperAssignments(state).replaceWorker(plan.room,role,incumbent.id,successor.id);
    }
  }
}

function stage(state: StatePort,plan: KeeperRecruitment,work: KeeperExtraction,index: 0 | 1,order: SpawnRequest,incumbent: Creep) {
  const ttl = incumbent.ticksToLive ?? 0;
  const remaining = plan.expiresAt-Game.time;
  const lead = CREEP_SPAWN_TIME*order.body.length+work.exitTicks+work.approachTicks;
  if (remaining <= lead || !replacementDue(ttl,order.body.length,work.exitTicks+work.approachTicks,3)) return;
  stageKeeperRelief(state,plan,'work',index,order);
}

export function stageKeeperRelief(state: StatePort,plan: KeeperRecruitment,crew: 'work' | 'combat',index: 0 | 1,order: SpawnRequest) {
  const name = order.name.replace(/:relief:[0-9]+$/,'')+':relief:'+Game.time;
  return createKeeperRecruitment(state).replaceOrder(plan.room,crew,index,order.id,{ ...order,name,id: name,readyAt: Game.time });
}

function canHandoff(state: StatePort,home: string,work: KeeperExtraction,incumbent: Creep,successor: Creep) {
  const threshold = work.exitTicks+work.approachTicks;
  return readyAtHome(state,incumbent,home) && readyAtHome(state,successor,home)
    && appropriateLifetime(incumbent,successor,threshold)
    && !createPowerAssignments(state).read().some(plan => actorsOf(plan).includes(successor.id));
}

function readyAtHome(state: StatePort,unit: Creep,home: string) {
  return keeperInside(unit,home) && !unit.spawning && unit.store.getUsedCapacity() === 0 && transferSettled(state,unit);
}

function appropriateLifetime(incumbent: Creep,successor: Creep,threshold: number) {
  return successor.hits === successor.hitsMax && (incumbent.ticksToLive ?? 0) <= threshold
    && (successor.ticksToLive ?? 0) > threshold;
}

function transferSettled(state: StatePort,unit: Creep) {
  const journal = createTransferJournal(state,unit.id).peek();
  return !journal?.attempt || journal.acknowledged && journal.result?.status !== 'unknown';
}

export function requestKeeperBirths(dispatch: Dispatch,queue: Queue,orders: readonly SpawnRequest[]) {
  const pending = orders.filter(order => Game.time+CREEP_SPAWN_TIME*order.body.length < order.expiresAt && !Game.creeps[order.name]);
  if (!pending.length) return;
  queue.submitMissing(pending);
  dispatch.activate();
}

export function observedRecruit(order: SpawnRequest) {
  const unit = Game.creeps[order.name], population = unit?.memory.population;
  return unit?.my && population?.owner === order.owner && population.home === order.room
    && JSON.stringify(unit.body.map(part => part.type)) === JSON.stringify(order.body) ? unit : undefined;
}
