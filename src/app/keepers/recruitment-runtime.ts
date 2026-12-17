import type { RuntimeConfig } from '../../config/model';
import { bodyCost } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { createKeeperAssignments,keeperActive } from '../../features/expeditions/keeper-assignments';
import type { KeeperAssignment } from '../../features/expeditions/keeper-assignments';
import { createKeeperRecruitment,keeperCrewOrders,keeperRecruitOwner } from '../../features/expeditions/keeper-recruitment';
import type { KeeperRecruitment } from '../../features/expeditions/keeper-recruitment';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { requestExpeditionVision } from '../expeditions/vision';
import { assignKeeperExtraction } from './extraction-operator';
import { adoptKeeperPatrol } from './operator';
import { keeperCorridor } from './route';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Context = Parameters<EmpireFeature['run']>[0];

export function admitKeeperSpawn(state: StatePort,request: SpawnRequest,dispatch: Dispatch) {
  if (!request.owner.startsWith('keeper-recruit:')) return true;
  const plan = createKeeperRecruitment(state).read().find(item => keeperRecruitOwner(item.room) === request.owner);
  const home = plan && Game.rooms[plan.home];
  if (!plan || !home?.controller?.my || !keeperCrewOrders(plan).some(order => matches(order,request))) return false;
  return Game.time+CREEP_SPAWN_TIME*request.body.length < plan.expiresAt
    && dispatch.structures.availableEnergy(home.name,home.energyAvailable) >= bodyCost(request.body)+plan.protectedEnergy;
}
function matches(order: SpawnRequest,request: SpawnRequest) {
  return request.id === order.id && request.name === order.name && request.room === order.room
    && request.priority === order.priority && request.expiresAt === order.expiresAt && request.readyAt >= order.readyAt
    && ordinaryOrder(request) && JSON.stringify(request.body) === JSON.stringify(order.body);
}

function ordinaryOrder(request: SpawnRequest) {
  return !request.placement && !request.boost && !request.admission && request.home === undefined;
}

export function createNativeKeeperRecruitment(state: StatePort,dispatch: Dispatch) {
  const store = createKeeperRecruitment(state), assignments = createKeeperAssignments(state);
  const feature: EmpireFeature = { id: 'keeper-recruitment',scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    const active = assignments.read();
    for (const plan of store.read()) {
      const queue = createSpawnQueue(state,plan.home);
      if (plan.expiresAt <= Game.time || !Game.rooms[plan.home]?.controller?.my) {
        queue.cancelOwners(new Set([keeperRecruitOwner(plan.room)]));
        store.remove(plan.room);
      } else {
        const patrol = active.find(assignment => assignment.room === plan.room);
        runCampaign(state,dispatch,plan,patrol,context,queue);
      }
    }
  } };
  return { feature,claim() {
    const active = assignments.read();
    for (const plan of store.read()) {
      const patrol = active.find(assignment => assignment.room === plan.room);
      for (const order of waitingOrders(plan,patrol)) {
        if (observed(order)) dispatch.arbiter.claim(order.name,keeperRecruitOwner(plan.room));
      }
    }
  } };
}
function waitingOrders(plan: KeeperRecruitment,patrol: KeeperAssignment | undefined) {
  if (!patrol) return keeperCrewOrders(plan);
  return [...(keeperActive(patrol) ? [] : plan.orders),...(patrol.extraction ? [] : plan.extraction?.orders ?? [])];
}

function runCampaign(state: StatePort,dispatch: Dispatch,plan: KeeperRecruitment,patrol: KeeperAssignment | undefined,
  context: Context,queue: ReturnType<typeof createSpawnQueue>) {
  if (!patrol || (!keeperActive(patrol) && !patrol.extraction)) {
    recruit(state,dispatch,plan,context,queue);
  } else if (keeperActive(patrol) && patrol.phase !== 'recall' && !patrol.extraction && plan.extraction) {
    recruitWorkers(state,dispatch,plan,context,queue);
  }
}

function recruitWorkers(state: StatePort,dispatch: Dispatch,plan: KeeperRecruitment,context: Context,queue: ReturnType<typeof createSpawnQueue>) {
  const config = context.rooms.get(plan.home)?.values, work = plan.extraction;
  if (!config || !work) return;
  requestBirths(dispatch,queue,work.orders);
  const [miner,hauler] = work.orders.map(observed);
  if (miner && hauler && pairReady(miner,hauler) && Game.rooms[plan.room]) {
    assignKeeperExtraction(state,plan.room,{ miner: miner.name,hauler: hauler.name,source: work.source,container: work.container },config);
  }
}

function recruit(state: StatePort,dispatch: Dispatch,plan: KeeperRecruitment,context: Context,queue: ReturnType<typeof createSpawnQueue>) {
  const config = context.rooms.get(plan.home)?.values, home = Game.rooms[plan.home];
  if (!config || !home) return;
  const [attacker,healer] = plan.orders.map(observed);
  const route = keeperCorridor(state,home,plan.home,plan.room,plan.room,config);
  if (!route || pairReady(attacker,healer)) {
    requestExpeditionVision(state,{ owner: 'keeper-patrols',id: plan.room,home: plan.home,room: plan.room,expiresAt: plan.expiresAt },config);
  }
  if (!route) return;
  requestBirths(dispatch,queue,plan.orders);
  deploy(state,plan,config,attacker,healer);
}

function requestBirths(dispatch: Dispatch,queue: ReturnType<typeof createSpawnQueue>,orders: readonly SpawnRequest[]) {
  const pending = orders.filter(order => Game.time+CREEP_SPAWN_TIME*order.body.length < order.expiresAt && !Game.creeps[order.name]);
  if (!pending.length) return;
  queue.submitMissing(pending);
  dispatch.activate();
}

function deploy(state: StatePort,plan: KeeperRecruitment,config: Readonly<RuntimeConfig>,attacker?: Creep,healer?: Creep) {
  if (attacker && healer && pairReady(attacker,healer) && Game.rooms[plan.room]) {
    adoptKeeperPatrol(state,plan.home,plan.room,attacker.name,healer.name,plan.expiresAt-Game.time,config);
  }
}

function pairReady(attacker: Creep | undefined,healer: Creep | undefined) {
  return !!attacker && !!healer && !attacker.spawning && !healer.spawning;
}

function observed(order: SpawnRequest) {
  const unit = Game.creeps[order.name], population = unit?.memory.population;
  return unit?.my && population?.owner === order.owner && population.home === order.room
    && JSON.stringify(unit.body.map(part => part.type)) === JSON.stringify(order.body) ? unit : undefined;
}
