import { recruitBoostStatus, releaseOrphanRecruitBoosts, releaseRecruitBoosts } from './recruit-boosts';
import { combatPairsOf } from '../../features/expeditions/power-assignments';
import { requestPowerHandoffVision } from './vision';
import { bodyCost } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { createPowerRecruitment, powerRecruitOwner } from '../../features/expeditions/power-recruitment';
import type { PowerRecruitment } from '../../features/expeditions/power-recruitment';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { adoptPowerExpedition } from './adopt';
import { powerCorridor, powerReturnRoute } from './return-route';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function admitPowerSpawn(state: StatePort,request: SpawnRequest,dispatch: Dispatch): boolean {
  if (!request.owner.startsWith('power-recruit:')) return true;
  const plan = createPowerRecruitment(state).read().find(entry => powerRecruitOwner(entry.bank) === request.owner);
  const order = plan?.orders.find(entry => entry.id === request.id);
  if (!plan || !order || !matchingOrder(order,request)) return false;
  const home = availableHome(state,plan);
  return !!home && dispatch.structures.availableEnergy(home.name,home.energyAvailable) >= bodyCost(request.body)+plan.protectedEnergy;
}

function matchingOrder(expected: SpawnRequest,actual: SpawnRequest): boolean {
  return expected.name === actual.name && expected.room === actual.room && expected.priority === actual.priority
    && expected.expiresAt === actual.expiresAt && actual.readyAt >= expected.readyAt && !actual.placement
    && !actual.admission && actual.home === undefined
    && JSON.stringify(expected.boost) === JSON.stringify(actual.boost)
    && JSON.stringify(expected.body) === JSON.stringify(actual.body);
}

export function createNativePowerRecruitment(state: StatePort,dispatch: Dispatch) {
  const store = createPowerRecruitment(state);
  const feature: EmpireFeature = { id: 'power-recruitment',scope: 'empire',urgency: 'urgent',interval: 1,run() {
    const plans = store.read();
    releaseOrphanRecruitBoosts(state,plans);
    for (const plan of plans) {
      if (advanceRecruitment(state,dispatch,plan)) {
        releaseRecruitBoosts(state,plan);
        createSpawnQueue(state,plan.home).cancelOwners(new Set([powerRecruitOwner(plan.bank)]));
        store.remove(plan.bank);
      }
    }
  } };
  return { feature,claim() {
    for (const plan of store.read()) for (const order of plan.orders) {
      const unit = observedRecruit(order);
      if (unit && recruitBoostStatus(state,order,unit) === 'ready') dispatch.arbiter.claim(unit.name,'power-expedition:'+plan.bank);
    }
  } };
}

function advanceRecruitment(state: StatePort,dispatch: Dispatch,plan: PowerRecruitment): boolean {
  if (!availableHome(state,plan)) return true;
  const recruits = plan.orders.map(observedRecruit);
  if (recruits.every(ready)) return handoff(state,plan,recruits);
  const pending = plan.orders.filter(order => !observedRecruit(order));
  if (pending.some(order => order.expiresAt <= Game.time)) return true;
  if (pending.length) {
    createSpawnQueue(state,plan.home).submitMissing(pending);
    dispatch.activate();
  }
  return false;
}

function handoff(state: StatePort,plan: PowerRecruitment,recruits: readonly Creep[]) {
  const boosts = plan.orders.map((order,index) => recruitBoostStatus(state,order,recruits[index]!));
  if (boosts.includes('failed')) return true;
  if (boosts.includes('waiting')) return false;
  if (!Game.rooms[plan.target]) {
    requestPowerHandoffVision(state,plan);
    return false;
  }
  adoptRecruits(state,plan,recruits);
  return true;
}

function adoptRecruits(state: StatePort,plan: PowerRecruitment,recruits: readonly Creep[]) {
  const pairs = combatPairsOf(plan.formation).map((_pair,index) => ({ attacker: recruits[index*2]!.name,healer: recruits[index*2+1]!.name }));
  const [primary,...extraCombat] = pairs;
  const [hauler,...extraHaulers] = recruits.slice(pairs.length*2).map(unit => unit.name);
  adoptPowerExpedition(state,plan.home,plan.bank,{ ...primary!,extraCombat,hauler: hauler!,extraHaulers,formation: plan.formation });
}

function availableHome(state: StatePort,plan: PowerRecruitment) {
  const home = Game.rooms[plan.home];
  if (!home?.controller?.my || plan.expiresAt <= Game.time) return undefined;
  if (Game.rooms[plan.target] && !Game.getObjectById(plan.bank as Id<StructurePowerBank>)) return undefined;
  return powerCorridor(state,home,home.name,plan.target) && powerReturnRoute(state,home,plan.target,false) ? home : undefined;
}

function ready(creep: Creep | undefined): creep is Creep { return !!creep && !creep.spawning; }
function observedRecruit(order: SpawnRequest): Creep | undefined {
  const unit = Game.creeps[order.name];
  const population = unit?.memory.population;
  return unit?.my && population?.owner === order.owner && population.home === order.room
    && JSON.stringify(unit.body.map(part => part.type)) === JSON.stringify(order.body) ? unit : undefined;
}
