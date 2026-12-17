import type { ExpeditionView } from '../../features/expeditions/power-expedition';
import { collectPower, returnPower } from './hauling';
import type { HaulerView } from './hauling';
import { deployPowerSquad, outboundPowerRoute } from './deployment';
import { powerReturnRoute } from './return-route';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { observeTransfer } from '../../adapters/screeps/transfer-observation';
import { actorsOf, createPowerAssignments, formationHaulers, haulerIds } from '../../features/expeditions/power-assignments';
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
  const attacker = creep(assignment.attacker), healer = creep(assignment.healer);
  const depot = Game.getObjectById(assignment.depot as Id<StructureStorage | StructureTerminal>);
  const recovery = observePowerBankRecovery(bank,targetRoom,x,y), homeRoom = Game.rooms[home];
  const haul = observeHaulers(state,homeRoom,assignment,saved.phase);
  const combat = observeCombat(attacker,healer,new RoomPosition(x,y,targetRoom),assignment);
  const outbound = outboundPowerRoute(state,homeRoom,assignment,saved.phase);
  const squad = [attacker,healer,...haul.units];
  const step = store.advanceWithReceipts({ tick: Game.time,sight: recovery.sight,routeSafe: routesAdmitted(haul.safe,outbound,assignment,saved.phase),
    combatFeasible: canBreakBank(combat.damage,recovery,attacker,healer),combat: combat.status,haul: haul.status,
    cargo: haul.cargo,returned: squadReturned(home,haul.cargo,squad) },observeTransfer);
  if (step?.decision === 'finish' || ['complete','partial','abandoned'].includes(saved.phase)) return 'finished';
  const context = { state,dispatch,assignment,homeRoom,depot,outbound };
  stepSquad(step?.decision,context,squad,haul.views,{ attacker,healer,recovery,store,cargo: haul.cargo });
}

function routesAdmitted(inbound: boolean,outbound: RoutePolicy | undefined,plan: PowerAssignment,phase: string) {
  return inbound && (!plan.formation || !['travel','rally'].includes(phase) || !!outbound);
}

interface RegroupContext {
  state: StatePort;
  dispatch: Dispatch;
  assignment: PowerAssignment;
  homeRoom: Room | undefined;
  depot: StructureStorage | StructureTerminal | null;
  outbound: RoutePolicy | undefined;
}
interface Engagement {
  attacker: Creep | null;
  healer: Creep | null;
  recovery: ReturnType<typeof observePowerBankRecovery>;
  store: Store;
  cargo: number;
}

function stepSquad(decision: string | undefined,context: RegroupContext,units: readonly (Creep | null)[],
  haulers: readonly HaulerView[],{ attacker,healer,recovery,store,cargo }: Engagement) {
  const { state,dispatch,assignment,homeRoom,depot,outbound } = context;
  const bank = assignment.bank, owner = ownerOf(bank);
  if (decision === 'travel' || decision === 'rally') deployPowerSquad(dispatch,assignment,owner,outbound,units);
  if (decision === 'engage' && attacker && healer) engage(dispatch,owner,bank,attacker,healer);
  if (decision === 'collect' && 'ruin' in recovery) collectPower({ store,dispatch,owner,bank },haulers,recovery.ruin,cargo);
  if (decision === 'return') {
    const loaded = new Set(haulers.filter(item => item.cargo > 0).map(item => item.unit.id));
    escortHome(state,dispatch,homeRoom,depot,bank,units.filter(unit => unit && !loaded.has(unit.id)));
    returnPower({ store,dispatch,owner,bank },haulers,depot);
  }
}

function squadReturned(home: string,cargo: number,units: readonly (Creep | null)[]) {
  return cargo === 0 && units.every(unit => !unit || unit.pos.roomName === home);
}

function routeFromOwnedHome(state: StatePort,home: Room | undefined,origin: string,phase: string) {
  return home?.controller?.my ? powerReturnRoute(state,home,origin,phase === 'return') : undefined;
}

function escortHome(state: StatePort,dispatch: Dispatch,home: Room | undefined,depot: RegroupContext['depot'],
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

function observeHaulers(state: StatePort,home: Room | undefined,plan: PowerAssignment,phase: string) {
  const units = haulerIds(plan).map(creep);
  const views = units.flatMap(unit => unit?.my ? [{ unit,cargo: unit.store.getUsedCapacity(RESOURCE_POWER),
    route: routeFromOwnedHome(state,home,unit.pos.roomName,phase) }] : []);
  return { units,views,status: haulStatus(units,views,plan),safe: views.length > 0 && views.every(view => !!view.route),
    cargo: views.reduce((sum,view) => sum+view.cargo,0) };
}

function haulStatus(units: readonly (Creep | null)[],views: readonly HaulerView[],plan: PowerAssignment): ExpeditionView['haul'] {
  if (views.length !== units.length) return 'lost';
  const target = plan.targetRoom ?? plan.home;
  const ready = plan.formation
    ? formationHaulers(plan.formation).every((tile,index) => onTile(views[index]!.unit,target,tile))
    : views.every(({ unit }) => unit.pos.isNearTo(new RoomPosition(plan.x,plan.y,target)));
  return ready ? 'ready' : 'moving';
}

function canBreakBank(damage: number,recovery: Engagement['recovery'],attacker: Creep | null,healer: Creep | null) {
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
function atTile(unit: Creep,plan: PowerAssignment,role: 'attacker' | 'healer') {
  const tile = plan.formation?.[role];
  return !!tile && onTile(unit,plan.targetRoom ?? plan.home,tile);
}
function onTile(unit: Creep,room: string,tile: { x: number; y: number }) {
  return unit.pos.roomName === room && unit.pos.x === tile.x && unit.pos.y === tile.y;
}

function engage(dispatch: Dispatch,owner: string,id: string,attacker: Creep,healer: Creep): void {
  const bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!bank) return;
  dispatch.arbiter.issue(attacker.name,owner,['combat'],() => attacker.attack(bank),code => code === OK);
  dispatch.arbiter.issue(healer.name,owner,['combat'],() => healer.heal(attacker),code => code === OK);
}
