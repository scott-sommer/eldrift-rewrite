import type { RuntimeConfig } from '../../config/model';
import { bodyCost } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { createKeeperAssignments,keeperActive } from '../../features/expeditions/keeper-assignments';
import type { KeeperAssignment } from '../../features/expeditions/keeper-assignments';
import { createKeeperRecruitment,keeperRecruitOwner } from '../../features/expeditions/keeper-recruitment';
import type { KeeperRecruitment } from '../../features/expeditions/keeper-recruitment';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { requestExpeditionVision } from '../expeditions/vision';
import { adoptKeeperPatrol } from './operator';
import { keeperCorridor } from './route';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Context = Parameters<EmpireFeature['run']>[0];

export function admitKeeperSpawn(state: StatePort,request: SpawnRequest,dispatch: Dispatch) {
  if (!request.owner.startsWith('keeper-recruit:')) return true;
  const plan = createKeeperRecruitment(state).read().find(item => keeperRecruitOwner(item.room) === request.owner);
  const home = plan && Game.rooms[plan.home];
  if (!plan || !home?.controller?.my || !plan.orders.some(order => matches(order,request))) return false;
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
      } else if (!occupied(active,plan.room)) {
        recruit(state,dispatch,plan,context,queue);
      }
    }
  } };
  return { feature,claim() {
    const active = assignments.read();
    for (const plan of store.read()) if (!occupied(active,plan.room)) for (const order of plan.orders) {
      if (observed(order)) dispatch.arbiter.claim(order.name,keeperRecruitOwner(plan.room));
    }
  } };
}
function occupied(plans: readonly KeeperAssignment[],room: string) {
  return plans.some(plan => plan.room === room && (keeperActive(plan) || plan.extraction));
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
  const orders = plan.orders.filter(order => Game.time+CREEP_SPAWN_TIME*order.body.length < plan.expiresAt && !Game.creeps[order.name]);
  if (orders.length) {
    queue.submitMissing(orders);
    dispatch.activate();
  }
  deploy(state,plan,config,attacker,healer);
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
