import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { Position } from '../../capabilities/movement/step';
import { room } from '../../features/remotes/assignment-validation';

export const transferPrefix = 'marked-transfer:';
export const stealPrefix = 'marked-steal:';
export interface MarkerHaulingOrder { kind: 'Transfer' | 'Steal'; home: string; owner: string; count: number; destination: Position }

export function markedHaulingOwner(owner: string): boolean {
  return owner.startsWith(transferPrefix) || owner.startsWith(stealPrefix);
}

export function readMarkerHaulingOrders(): Map<string,MarkerHaulingOrder> {
  const orders = new Map<string,MarkerHaulingOrder>();
  for (const flag of Object.values(Game.flags)) {
    const order = readOrder(flag);
    if (order) orders.set(order.owner,order);
  }
  return orders;
}

function readOrder(flag: Flag): MarkerHaulingOrder | undefined {
  const match = /^(Transfer|Steal):([1-9]):([^:]+)$/.exec(flag.name);
  const home = match?.[3];
  if (!match || !room(home)) return undefined;
  const origin = Game.rooms[home];
  if (!origin?.controller?.my) return undefined;
  const kind = match[1] === 'Transfer' ? 'Transfer' : 'Steal';
  if (!validAnchor(origin,flag,kind)) return undefined;
  const owner = (kind === 'Transfer' ? transferPrefix : stealPrefix) + flag.name;
  return { kind,home,owner,count: Number(match[2]),destination: movementPosition(flag.pos) };
}

function validAnchor(home: Room,flag: Flag,kind: MarkerHaulingOrder['kind']): boolean {
  if (kind === 'Steal') return !!(home.storage || home.terminal);
  return !!home.storage && !home.storage.pos.isEqualTo(flag.pos);
}
