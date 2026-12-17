import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { Position } from '../../capabilities/movement/step';
import { room } from '../../features/remotes/assignment-validation';
import type { EmpireFeature } from '../runtime-model';

export const pressurePrefix = 'controller-pressure:';
export interface PressureOrder { home: string; owner: string; count: number; anchor: Position; controller?: StructureController; hostile: boolean }

export function controllerPressureOrders({ rooms }: Parameters<EmpireFeature['run']>[0]): Map<string,PressureOrder> {
  const orders = new Map<string,PressureOrder>();
  for (const flag of Object.values(Game.flags)) {
    const command = parsePressureFlag(flag.name);
    if (!command) continue;
    const { home,count } = command;
    const order = readPressure(flag,home,count,rooms.get(home)?.values.allies ?? []);
    if (order) orders.set(order.owner,order);
  }
  return orders;
}

function parsePressureFlag(name: string): { home: string; count: number } | undefined {
  const match = /^Down:(?:([1-9]):)?([^:]+)$/.exec(name);
  const home = match?.[2];
  if (!match || !room(home) || !Game.rooms[home]?.controller?.my) return undefined;
  return { home,count: match[1] ? Number(match[1]) : 4 };
}

function readPressure(flag: Flag,home: string,count: number,allies: readonly string[]): PressureOrder | undefined {
  const anchor = movementPosition(flag.pos), view = Game.rooms[anchor.room], controller = view?.controller;
  if (anchor.room === home || view && !controller?.pos.isEqualTo(flag.pos)) return undefined;
  if (controller?.my) return undefined;
  const sponsor = Game.rooms[home]!.controller!.owner!.username;
  const user = controllerOccupant(controller);
  if (user && user !== sponsor && allies.includes(user)) return undefined;
  const identity = pressurePrefix + flag.name;
  return { home,owner: identity,count,anchor,hostile: !!user && user !== sponsor,...(controller ? { controller } : {}) };
}

function controllerOccupant(controller: StructureController | undefined): string | undefined {
  return controller?.owner?.username ?? controller?.reservation?.username;
}
