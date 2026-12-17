import { deployPowerSquad, outboundPowerRoute } from './deployment';
import { powerReturnRoute } from './return-route';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import { createCreepActions } from '../../adapters/screeps/creep-actions';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { observeTransfer } from '../../adapters/screeps/transfer-observation';
import type { TransferAttempt } from '../../capabilities/logistics/confirmation';
import { actorsOf, createPowerAssignments } from '../../features/expeditions/power-assignments';
import type { PowerAssignment } from '../../features/expeditions/power-assignments';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { observePowerBankRecovery } from '../native-power-bank-recovery';
import type { EmpireFeature } from '../runtime-model';
import { intactPairDamage } from './paired-combat';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Store = ReturnType<typeof createPowerExpeditionStore>;
const ownerOf = (bank: string) => 'power-expedition:'+bank;
const creep = (id: string) => Game.getObjectById(id as Id<Creep>);

export function createNativePowerExpeditions(state: StatePort,dispatch: Dispatch) {
  const assignments = createPowerAssignments(state);
  const feature: EmpireFeature = { id: 'power-expeditions',scope: 'empire',urgency: 'urgent',interval: 1,run() {
    for (const assignment of assignments.read()) {
      const store = createPowerExpeditionStore(state,assignment.bank);
      const result = runAssignment(state,assignment,store,dispatch);
      if (result === 'finished' || result === 'missing') assignments.remove(assignment.bank);
    }
  } };
  return { feature,claim() {
    for (const assignment of assignments.read()) for (const id of actorsOf(assignment)) {
      const unit = creep(id);
      if (unit?.my) dispatch.arbiter.claim(unit.name,ownerOf(assignment.bank));
    }
  } };
}

function runAssignment(state: StatePort,assignment: PowerAssignment,store: Store,dispatch: Dispatch) {
  const { bank,home,x,y,targetRoom = home } = assignment;
  const saved = store.read();
  if (!saved) return 'missing';
  const attacker = creep(assignment.attacker), healer = creep(assignment.healer), hauler = creep(assignment.hauler);
  const depot = Game.getObjectById(assignment.depot as Id<StructureStorage | StructureTerminal>);
  const recovery = observePowerBankRecovery(bank,targetRoom,x,y);
  const cargo = hauler?.store.getUsedCapacity(RESOURCE_POWER) ?? 0;
  const combat = observeCombat(attacker,healer,new RoomPosition(x,y,targetRoom),assignment);
  const origin = hauler?.pos.roomName ?? targetRoom, homeRoom = Game.rooms[home];
  const route = routeFromOwnedHome(state,homeRoom,origin,saved.phase);
  const outbound = outboundPowerRoute(state,homeRoom,assignment,saved.phase);
  const step = store.advanceWithReceipts({ tick: Game.time,sight: recovery.sight,routeSafe: routesAdmitted(route,outbound,assignment,saved.phase),
    combatFeasible: canBreakBank(combat.damage,recovery,attacker,healer),combat: combat.status,haul: observeHaul(hauler,x,y,targetRoom,assignment),cargo,returned: squadReturned(home,cargo,[attacker,healer,hauler]) },observeTransfer);
  if (step?.decision === 'finish' || ['complete','partial','abandoned'].includes(saved.phase)) return 'finished';
  regroupOrReturn(step?.decision,{ state,dispatch,assignment,homeRoom,depot,outbound,cargo },{ attacker,healer,hauler });
  issueDecision(step?.decision,{ attacker,healer,hauler,depot,recovery,route },bank,store,dispatch,cargo);
}

function routesAdmitted(inbound: RoutePolicy | undefined,outbound: RoutePolicy | undefined,plan: PowerAssignment,phase: string) {
  return !!inbound && (!plan.formation || !['travel','rally'].includes(phase) || !!outbound);
}

interface RegroupContext {
  state: StatePort;
  dispatch: Dispatch;
  assignment: PowerAssignment;
  homeRoom: Room | undefined;
  depot: ActionView['depot'];
  outbound: RoutePolicy | undefined;
  cargo: number;
}
function regroupOrReturn(decision: string | undefined,context: RegroupContext,
  units: { attacker: Creep | null; healer: Creep | null; hauler: Creep | null }) {
  const { state,dispatch,assignment,homeRoom,depot,outbound,cargo } = context;
  if (decision === 'return') escortHome(state,dispatch,homeRoom,depot,assignment.bank,[units.attacker,units.healer,cargo ? null : units.hauler]);
  if (decision === 'travel' || decision === 'rally') deployPowerSquad(dispatch,assignment,ownerOf(assignment.bank),outbound,units);
}

function squadReturned(home: string,cargo: number,units: readonly (Creep | null)[]) {
  return cargo === 0 && units.every(unit => !unit || unit.pos.roomName === home);
}

function routeFromOwnedHome(state: StatePort,home: Room | undefined,origin: string,phase: string) {
  return home?.controller?.my ? powerReturnRoute(state,home,origin,phase === 'return') : undefined;
}

function escortHome(state: StatePort,dispatch: Dispatch,home: Room | undefined,depot: ActionView['depot'],
  bank: string,units: readonly (Creep | null)[]) {
  if (!home?.controller?.my || !depot?.my) return;
  for (const unit of units) {
    if (!unit?.my || unit.pos.roomName === home.name) continue;
    const route = powerReturnRoute(state,home,unit.pos.roomName,true);
    if (!route) continue;
    dispatch.activate();
    dispatch.movement.move(unit,{ owner: ownerOf(bank),destination: movementPosition(depot.pos),range: 3,policy: route });
  }
}

interface ActionView {
  attacker: Creep | null;
  healer: Creep | null;
  hauler: Creep | null;
  depot: StructureStorage | StructureTerminal | null;
  route: RoutePolicy | undefined;
  recovery: ReturnType<typeof observePowerBankRecovery>;
}
function issueDecision(decision: string | undefined,{ attacker,healer,hauler,depot,recovery,route }: ActionView,
  bank: string,store: Store,dispatch: Dispatch,cargo: number) {
  const owner = ownerOf(bank);
  if (decision === 'engage' && attacker && healer) engage(dispatch,owner,bank,attacker,healer);
  if (decision === 'collect' && hauler && 'ruin' in recovery) collect(store,dispatch,owner,hauler,recovery.ruin,cargo);
  if (decision === 'return' && route) deposit(store,dispatch,owner,hauler,depot,bank,cargo,route);
}
function collect(store: Store,dispatch: Dispatch,owner: string,hauler: Creep,ruinId: string,cargo: number) {
  const saved = store.read(), ruin = Game.getObjectById(ruinId as Id<Ruin>);
  if (!saved || !ruin) return;
  const amount = Math.min(ruin.store.getUsedCapacity(RESOURCE_POWER),saved.targetPower-saved.delivered-cargo);
  if (amount > 0) createCreepActions(hauler,owner,dispatch.arbiter).withdraw(ruin,RESOURCE_POWER,amount);
}
function deposit(store: Store,dispatch: Dispatch,owner: string,hauler: Creep | null,depot: ActionView['depot'],bank: string,cargo: number,route: RoutePolicy) {
  if (hauler && depot?.my && cargo) returnCargo(store,dispatch,owner,hauler,depot,bank,cargo,route);
}

function canBreakBank(damage: number,recovery: ActionView['recovery'],attacker: Creep | null,healer: Creep | null) {
  if (damage <= 0) return false;
  if (!('hits' in recovery)) return true;
  const attackTicks = Math.ceil(recovery.hits/damage);
  return Game.time+attackTicks < recovery.expiresAt
    && attackTicks <= Math.min(attacker?.ticksToLive ?? 0,healer?.ticksToLive ?? 0);
}

function observeCombat(attacker: Creep | null,healer: Creep | null,bank: RoomPosition,plan: PowerAssignment) {
  if (!attacker?.my || !healer?.my) return { damage: 0,status: 'lost' as const };
  const ready = plan.formation ? atTile(attacker,plan,'attacker') && atTile(healer,plan,'healer')
    : attacker.pos.isNearTo(bank) && healer.pos.isNearTo(attacker);
  return { damage: intactPairDamage(attacker,healer),status: ready ? 'ready' as const : 'moving' as const };
}
function observeHaul(hauler: Creep | null,x: number,y: number,home: string,plan: PowerAssignment) {
  if (!hauler?.my) return 'lost';
  const ready = plan.formation ? atTile(hauler,plan,'hauler') : hauler.pos.isNearTo(new RoomPosition(x,y,home));
  return ready ? 'ready' : 'moving';
}

function atTile(unit: Creep,plan: PowerAssignment,role: 'attacker' | 'healer' | 'hauler') {
  const tile = plan.formation?.[role];
  return !!tile && unit.pos.roomName === (plan.targetRoom ?? plan.home) && unit.pos.x === tile.x && unit.pos.y === tile.y;
}

function engage(dispatch: Dispatch,owner: string,id: string,attacker: Creep,healer: Creep): void {
  const bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!bank) return;
  dispatch.arbiter.issue(attacker.name,owner,['combat'],() => attacker.attack(bank),code => code === OK);
  dispatch.arbiter.issue(healer.name,owner,['combat'],() => healer.heal(attacker),code => code === OK);
}

function returnCargo(store: Store,dispatch: Dispatch,owner: string,hauler: Creep,depot: StructureStorage | StructureTerminal,bank: string,cargo: number,route: RoutePolicy) {
  if (!hauler.pos.isNearTo(depot)) {
    dispatch.activate();
    dispatch.movement.move(hauler,{ owner,destination: movementPosition(depot.pos),range: 1,
      policy: route });
    return;
  }
  const amount = Math.min(cargo,depot.store.getFreeCapacity(RESOURCE_POWER));
  if (!amount) return;
  const tick = Game.time;
  const attempt: TransferAttempt = { id: hauler.id+':'+tick,requestKey: bank,tick,unit: hauler.id,target: depot.id,
    kind: 'transfer',room: depot.pos.roomName,resource: RESOURCE_POWER,amount,cargoBefore: cargo };
  if (store.stageDeposit(attempt)) createCreepActions(hauler,owner,dispatch.arbiter).transfer(depot,RESOURCE_POWER,amount);
}
