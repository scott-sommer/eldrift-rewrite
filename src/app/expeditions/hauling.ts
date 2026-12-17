import { createCreepActions } from '../../adapters/screeps/creep-actions';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { TransferAttempt } from '../../capabilities/logistics/confirmation';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import type { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import type { createNativeDispatch } from '../native-dispatch';

type Store = ReturnType<typeof createPowerExpeditionStore>;
type Dispatch = ReturnType<typeof createNativeDispatch>;
type Depot = StructureStorage | StructureTerminal;
export interface HaulerView { unit: Creep; cargo: number; route: RoutePolicy | undefined }
interface HaulingContext { store: Store; dispatch: Dispatch; owner: string; bank: string }

export function collectPower(context: HaulingContext,haulers: readonly HaulerView[],ruinId: string,cargo: number) {
  const saved = context.store.read(), ruin = Game.getObjectById(ruinId as Id<Ruin>);
  if (!saved || !ruin) return;
  let available = Math.min(ruin.store.getUsedCapacity(RESOURCE_POWER),saved.targetPower-saved.delivered-cargo);
  for (const { unit } of haulers) {
    const amount = Math.min(unit.store.getFreeCapacity(RESOURCE_POWER),available);
    if (amount <= 0) continue;
    const result = createCreepActions(unit,context.owner,context.dispatch.arbiter).withdraw(ruin,RESOURCE_POWER,amount);
    if (result.status === 'issued') available -= amount;
  }
}

export function returnPower(context: HaulingContext,haulers: readonly HaulerView[],depot: Depot | null) {
  if (!depot?.my) return;
  let free = depot.store.getFreeCapacity(RESOURCE_POWER);
  for (const { unit,cargo,route } of haulers) {
    if (!route || !cargo) continue;
    if (!unit.pos.isNearTo(depot)) {
      context.dispatch.activate();
      context.dispatch.movement.move(unit,{ owner: context.owner,destination: movementPosition(depot.pos),range: 1,policy: route });
      continue;
    }
    const amount = Math.min(free,cargo);
    if (amount > 0 && stageTransfer(context,unit,depot,cargo,amount)) free -= amount;
  }
}

function stageTransfer({ store,dispatch,owner,bank }: HaulingContext,unit: Creep,depot: Depot,cargo: number,amount: number): boolean {
  const tick = Game.time;
  const attempt: TransferAttempt = { id: unit.id+':'+tick,requestKey: bank,tick,unit: unit.id,target: depot.id,
    kind: 'transfer',room: depot.pos.roomName,resource: RESOURCE_POWER,amount,cargoBefore: cargo };
  if (!store.stageDeposit(attempt)) return false;
  createCreepActions(unit,owner,dispatch.arbiter).transfer(depot,RESOURCE_POWER,amount);
  return true;
}
