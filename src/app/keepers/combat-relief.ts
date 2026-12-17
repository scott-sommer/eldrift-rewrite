import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { replacementDue } from '../../capabilities/spawning/request';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { RuntimeConfig } from '../../config/model';
import { createKeeperAssignments } from '../../features/expeditions/keeper-assignments';
import type { KeeperAssignment } from '../../features/expeditions/keeper-assignments';
import type { KeeperRecruitment } from '../../features/expeditions/keeper-recruitment';
import type { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { routeIntel } from '../native-power-bank-route';
import { measureRemoteLeg } from '../remotes/assessment/travel';
import { keeperCorridor } from './route';
import { observedRecruit,requestKeeperBirths,stageKeeperRelief } from './worker-relief';

type Queue = ReturnType<typeof createSpawnQueue>;
type Dispatch = ReturnType<typeof createNativeDispatch>;
interface Relief {
  plan: KeeperRecruitment;
  patrol: KeeperAssignment;
  home: Room;
  config: Readonly<RuntimeConfig>;
}

export function keeperCombatRelief(state: StatePort,dispatch: Dispatch,plan: KeeperRecruitment,patrol: KeeperAssignment,
  queue: Queue,config: Readonly<RuntimeConfig>) {
  const home = Game.rooms[plan.home];
  if (!home?.controller?.my) return false;
  const context = { plan,patrol,home,config };
  return evaluate(state,dispatch,queue,context,0) || evaluate(state,dispatch,queue,context,1);
}

function evaluate(state: StatePort,dispatch: Dispatch,queue: Queue,context: Relief,index: 0 | 1) {
  const { plan,patrol } = context;
  const id = index === 0 ? patrol.attacker : patrol.healer;
  const incumbent = Game.getObjectById(id as Id<Creep>);
  if (!incumbent?.my) return false;
  const order = plan.orders[index];
  if (incumbent.name !== order.name) {
    requestKeeperBirths(dispatch,queue,[order]);
    return recallWhenReady(state,context,incumbent,order);
  }
  if (Game.time % 5 === 0) planRelief(state,context,incumbent,order,index);
  return false;
}

function planRelief(state: StatePort,context: Relief,incumbent: Creep,order: SpawnRequest,index: 0 | 1) {
  const { plan } = context, ttl = incumbent.ticksToLive ?? 0;
  if (Game.time+ttl >= plan.expiresAt) return;
  const returning = returnTicks(state,context,incumbent);
  if (returning === undefined) return;
  const reserve = returning+8;
  if (replacementDue(ttl,order.body.length,reserve,5)) stageKeeperRelief(state,plan,'combat',index,order);
}

function recallWhenReady(state: StatePort,context: Relief,incumbent: Creep,order: SpawnRequest) {
  const successor = observedRecruit(order);
  const returning = !successor || successor.spawning ? returnTicks(state,context,incumbent) : undefined;
  const ready = successor && !successor.spawning;
  const deadline = returning !== undefined && (incumbent.ticksToLive ?? 0) <= returning+8;
  return (ready || deadline) && createKeeperAssignments(state).recall(context.plan.room,incumbent.id);
}

function returnTicks(state: StatePort,{ home,patrol,config }: Relief,unit: Creep) {
  const route = keeperCorridor(state,home,unit.pos.roomName,home.name,patrol.room,config,true);
  if (!route?.allowedRooms) return;
  const end = Math.min(Game.cpu.tickLimit,Game.cpu.getUsed()+config.remoteCpuBudget);
  const result = measureRemoteLeg(routeIntel(state),{ origin: movementPosition(unit.pos),destination: { room: home.name,x: 25,y: 25 },
    range: 20,body: unit.body.filter(part => part.hits > 0).map(part => part.type),load: unit.store.getUsedCapacity(),clock: 'action' },
  [...route.allowedRooms],config.remoteMaximumPathOps,createMatrixSnapshots(),() => Game.cpu.getUsed() < end);
  if (result.status === 'complete') return result.ticks;
}
