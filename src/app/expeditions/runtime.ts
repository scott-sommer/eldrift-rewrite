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
      const result = runAssignment(assignment,store,dispatch);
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

function runAssignment(assignment: PowerAssignment,store: Store,dispatch: Dispatch) {
  const { bank,home,x,y } = assignment;
  const saved = store.read();
  if (!saved) return 'missing';
  const attacker = creep(assignment.attacker), healer = creep(assignment.healer), hauler = creep(assignment.hauler);
  const depot = Game.getObjectById(assignment.depot as Id<StructureStorage | StructureTerminal>);
  const recovery = observePowerBankRecovery(bank,home,x,y);
  const cargo = hauler?.store.getUsedCapacity(RESOURCE_POWER) ?? 0;
  const combat = observeCombat(attacker,healer,new RoomPosition(x,y,home));
  const step = store.advanceWithReceipts({ tick: Game.time,sight: recovery.sight,routeSafe: !!Game.rooms[home]?.controller?.my,
    combatFeasible: combat.damage > 0,combat: combat.status,haul: observeHaul(hauler,x,y,home),cargo,returned: cargo === 0 },observeTransfer);
  if (step?.decision === 'finish' || ['complete','partial','abandoned'].includes(saved.phase)) return 'finished';
  issueDecision(step?.decision,{ attacker,healer,hauler,depot,recovery },bank,store,dispatch,cargo);
}

interface ActionView {
  attacker: Creep | null;
  healer: Creep | null;
  hauler: Creep | null;
  depot: StructureStorage | StructureTerminal | null;
  recovery: ReturnType<typeof observePowerBankRecovery>;
}
function issueDecision(decision: string | undefined,{ attacker,healer,hauler,depot,recovery }: ActionView,
  bank: string,store: Store,dispatch: Dispatch,cargo: number) {
  const owner = ownerOf(bank);
  if (decision === 'engage' && attacker && healer) engage(dispatch,owner,bank,attacker,healer);
  if (decision === 'collect' && hauler && 'ruin' in recovery) collect(store,dispatch,owner,hauler,recovery.ruin,cargo);
  if (decision === 'return') deposit(store,dispatch,owner,hauler,depot,bank,cargo);
}
function collect(store: Store,dispatch: Dispatch,owner: string,hauler: Creep,ruinId: string,cargo: number) {
  const saved = store.read(), ruin = Game.getObjectById(ruinId as Id<Ruin>);
  if (!saved || !ruin) return;
  const amount = Math.min(ruin.store.getUsedCapacity(RESOURCE_POWER),saved.targetPower-saved.delivered-cargo);
  if (amount > 0) createCreepActions(hauler,owner,dispatch.arbiter).withdraw(ruin,RESOURCE_POWER,amount);
}
function deposit(store: Store,dispatch: Dispatch,owner: string,hauler: Creep | null,depot: ActionView['depot'],bank: string,cargo: number) {
  if (hauler && depot?.my && cargo) returnCargo(store,dispatch,owner,hauler,depot,bank,cargo);
}

function observeCombat(attacker: Creep | null,healer: Creep | null,bank: RoomPosition) {
  if (!attacker?.my || !healer?.my) return { damage: 0,status: 'lost' as const };
  return { damage: intactPairDamage(attacker,healer),status: attacker.pos.isNearTo(bank) && healer.pos.isNearTo(attacker)
    ? 'ready' as const : 'moving' as const };
}
function observeHaul(hauler: Creep | null,x: number,y: number,home: string) {
  if (!hauler?.my) return 'lost';
  return hauler.pos.isNearTo(new RoomPosition(x,y,home)) ? 'ready' : 'moving';
}

function engage(dispatch: Dispatch,owner: string,id: string,attacker: Creep,healer: Creep): void {
  const bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!bank) return;
  dispatch.arbiter.issue(attacker.name,owner,['combat'],() => attacker.attack(bank),code => code === OK);
  dispatch.arbiter.issue(healer.name,owner,['combat'],() => healer.heal(attacker),code => code === OK);
}

function returnCargo(store: Store,dispatch: Dispatch,owner: string,hauler: Creep,depot: StructureStorage | StructureTerminal,bank: string,cargo: number) {
  if (!hauler.pos.isNearTo(depot)) {
    dispatch.activate();
    dispatch.movement.move(hauler,{ owner,destination: movementPosition(depot.pos),range: 1,
      policy: { version: 'power-home-return',maximumRooms: 1,allowedRooms: [depot.pos.roomName],blockedRooms: [],costs: {} } });
    return;
  }
  const amount = Math.min(cargo,depot.store.getFreeCapacity(RESOURCE_POWER));
  if (!amount) return;
  const tick = Game.time;
  const attempt: TransferAttempt = { id: hauler.id+':'+tick,requestKey: bank,tick,unit: hauler.id,target: depot.id,
    kind: 'transfer',room: depot.pos.roomName,resource: RESOURCE_POWER,amount,cargoBefore: cargo };
  if (store.stageDeposit(attempt)) createCreepActions(hauler,owner,dispatch.arbiter).transfer(depot,RESOURCE_POWER,amount);
}
