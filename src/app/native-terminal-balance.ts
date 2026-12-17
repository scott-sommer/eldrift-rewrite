import { logisticsPool } from '../capabilities/logistics/request';
import { createQuantityReservations } from '../persistence/quantities/store';
import type { StatePort } from '../persistence/versioned-state';
import type { RuntimeConfig } from '../config/model';
import { chooseSpecialTerminalMove } from '../features/trade/terminal-special';
import { chooseTerminalBalance } from '../features/trade/terminal-balance';
import type { TerminalBalanceRoom } from '../features/trade/terminal-balance';
import type { TerminalSendOrder,TerminalSendRequest } from '../features/trade/terminal-orders';
import type { EmpireFeatureContext } from './runtime-model';

export function planNativeTerminalBalance(state: StatePort,context: EmpireFeatureContext,orders: readonly TerminalSendOrder[]): TerminalSendRequest | undefined {
  if (orders.some(order => order.policy === 'balance' && order.attempt && !order.uncertain)) return;
  const occupied = new Set(orders.filter(order => order.attempt || (order.expiresAt > Game.time && order.sent < order.quantity))
    .flatMap(order => [order.from,order.to]));
  const booked = reservedQuantities(state);
  const rooms = [...context.rooms].flatMap(([name,config]) => {
    const view = !occupied.has(name) && balanceRoom(Game.rooms[name],config.values,booked);
    return view ? [view] : [];
  }).sort((a,b) => a.name.localeCompare(b.name));
  if (rooms.length < 2) return;
  const distance = (from: string,to: string) => Game.map.getRoomLinearDistance(from,to);
  const move = chooseSpecialTerminalMove(rooms,distance,terminalFee)
    ?? chooseTerminalBalance(rooms.filter(room => room.mode === undefined),balancedResources(),distance,terminalFee);
  if (move) return { id: 'balance-'+Game.time,policy: 'balance',from: move.from.name,to: move.to.name,resource: move.resource,
    quantity: move.quantity,reserveEnergy: move.from.energyReserve,reserveResource: move.sourceFloor,
    reserveCapacity: context.rooms.get(move.to.name)?.values.terminalFreeReserve ?? 0,expiresAt: Game.time+1 };
}

function terminalFee(quantity: number,from: string,to: string) {
  const map = Game.map as typeof Game.map & { hasTerminalConnection?: (from: string,to: string) => boolean };
  return map.hasTerminalConnection && !map.hasTerminalConnection(from,to) ? Infinity : Game.market.calcTransactionCost(quantity,from,to);
}

function reservedQuantities(state: StatePort) {
  const used = new Map<string,number>();
  for (const claim of createQuantityReservations(state).list(Game.time)) for (const { pool,amount } of claim.allocations) {
    used.set(pool,(used.get(pool) ?? 0)+amount);
  }
  return (pool: string) => used.get(pool) ?? 0;
}

function balanceRoom(room: Room | undefined,config: Readonly<RuntimeConfig>,booked: (pool: string) => number): TerminalBalanceRoom | undefined {
  if ((!config.terminalBalanceEnabled && !config.terminalDrainEnabled) || !room?.controller?.my) return;
  const terminal = room.terminal;
  if (!terminal?.my || !terminal.isActive()) return;
  const storage = room.storage?.my && room.storage.isActive() ? room.storage : undefined;
  const mode = config.terminalDrainEnabled ? 'drain' : config.upgradeRoomEnabled ? 'upgrade' : undefined;
  if (!mode && !storage) return;
  return { ...inventory(room.name,terminal,storage,config,booked),...(mode ? { mode } : {}) };
}

function inventory(name: string,terminal: StructureTerminal,storage: StructureStorage | undefined,config: Readonly<RuntimeConfig>,
  booked: (pool: string) => number): TerminalBalanceRoom {
  const stock = Object.fromEntries(Object.keys(terminal.store).map(resource =>
    [resource,terminal.store.getUsedCapacity(resource as ResourceConstant)-booked(logisticsPool('stock',terminal.id,resource))]));
  const terminalEnergy = stock.energy ?? 0;
  const bankedEnergy = storage?.store.energy ?? 0;
  const storageEnergy = storage ? bankedEnergy-booked(logisticsPool('stock',storage.id,RESOURCE_ENERGY)) : 0;
  const energy = terminalEnergy+storageEnergy;
  return { name,energy,terminalEnergy,ready: terminal.cooldown === 0,energyReserve: config.terminalBalanceEnergyReserve,
    free: Math.max(0,terminal.store.getFreeCapacity()-config.terminalFreeReserve-booked(logisticsPool('capacity',terminal.id))),
    used: terminal.store.getUsedCapacity(),minerals: terminal.store.getUsedCapacity()+(storage?.store.getUsedCapacity() ?? 0)-terminal.store.energy-bankedEnergy,stock };
}

function balancedResources() {
  const minerals = Object.entries(REACTIONS).flatMap(([base,products]) => [base,...Object.values(products)]);
  return [...new Set([...minerals,RESOURCE_POWER])].sort();
}
