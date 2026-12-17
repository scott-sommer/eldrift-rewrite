import type { ExpansionRequest } from '../../features/operator/expansion-requests';

export function ownsRoom(room: string) { return Game.rooms[room]?.controller?.my === true; }

export function expansionController(intent: ExpansionRequest) {
  const controller = Game.rooms[intent.target]?.controller;
  return controller?.pos.isEqualTo(intent.x,intent.y) ? controller : undefined;
}

export function targetAvailable(intent: ExpansionRequest) {
  if (!Game.rooms[intent.target]) return true;
  const controller = expansionController(intent);
  const username = Game.rooms[intent.home]?.controller?.owner?.username;
  return !!controller && !controller.owner && (!controller.reservation || controller.reservation.username === username);
}

export function availableGcl() {
  return Game.gcl.level - Object.values(Game.rooms).filter(room => room.controller?.my).length;
}
