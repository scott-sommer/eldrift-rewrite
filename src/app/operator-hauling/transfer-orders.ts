import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { Position } from '../../capabilities/movement/step';
import { room } from '../../features/remotes/assignment-validation';

export const transferPrefix = 'marked-transfer:';
export interface TransferOrder { home: string; owner: string; count: number; destination: Position }

export function readTransferOrders(): Map<string,TransferOrder> {
  const orders = new Map<string,TransferOrder>();
  for (const flag of Object.values(Game.flags)) {
    const match = /^Transfer:([1-9]):([^:]+)$/.exec(flag.name);
    const home = match?.[2];
    if (!match || !room(home)) continue;
    const origin = Game.rooms[home];
    if (!origin?.controller?.my || !origin.storage || origin.storage.pos.isEqualTo(flag.pos)) continue;
    const owner = transferPrefix + flag.name;
    orders.set(owner,{ home,owner,count: Number(match[1]),destination: movementPosition(flag.pos) });
  }
  return orders;
}
