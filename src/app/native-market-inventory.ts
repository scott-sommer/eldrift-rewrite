import { logisticsPool } from '../capabilities/logistics/request';
import type { MarketResource } from '../config/market';
import type { RuntimeConfig } from '../config/model';
import type { MarketTerminal } from '../features/trade/market-policy';
import { createQuantityReservations } from '../persistence/quantities/store';
import type { StatePort } from '../persistence/versioned-state';

export interface MarketRoom {
  terminal: StructureTerminal;
  config: Readonly<RuntimeConfig>;
}

export function marketRoom(room: Room | undefined,config: Readonly<RuntimeConfig>): MarketRoom | undefined {
  const terminal = room?.terminal;
  if (!room?.controller?.my || !terminal?.my || !terminal.isActive() || terminal.cooldown > 0) return;
  if (!config.marketTradeEnabled || config.terminalDrainEnabled || config.upgradeRoomEnabled) return;
  return { terminal,config };
}

export function marketStock(resource: MarketResource) {
  return Object.values(Game.rooms).filter(room => room.controller?.my).reduce((total,room) =>
    total+[room.storage,room.terminal].reduce((stock,store) => stock+(store?.my && store.isActive() ? store.store.getUsedCapacity(resource) : 0),0),0);
}

export function marketAvailability(state: StatePort,rooms: readonly MarketRoom[],resource: MarketResource): MarketTerminal[] {
  const used = new Map<string,number>();
  for (const claim of createQuantityReservations(state).list(Game.time)) for (const { pool,amount } of claim.allocations) {
    used.set(pool,(used.get(pool) ?? 0)+amount);
  }
  return rooms.map(({ terminal,config }) => ({
    room: terminal.room.name,
    energy: terminal.store.energy-config.marketEnergyReserve-(used.get(logisticsPool('stock',terminal.id,RESOURCE_ENERGY)) ?? 0),
    stock: terminal.store.getUsedCapacity(resource)-(used.get(logisticsPool('stock',terminal.id,resource)) ?? 0),
    capacity: terminal.store.getFreeCapacity()-config.terminalFreeReserve-(used.get(logisticsPool('capacity',terminal.id)) ?? 0),
  }));
}
