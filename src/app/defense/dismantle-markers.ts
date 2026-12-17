import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { Position } from '../../capabilities/movement/step';

export const dismantlePrefix = 'marked-dismantle:';

export function dismantleMarker(home: string): Position | undefined {
  const flag = Game.flags['Dismantle1:' + home];
  return flag && movementPosition(flag.pos);
}

export function markedStructure(marker: Position,allies: readonly string[]): Structure | undefined {
  const view = Game.rooms[marker.room];
  if (!view) return undefined;
  const origin = new RoomPosition(marker.x,marker.y,marker.room);
  return view.find(FIND_STRUCTURES).filter(item => eligible(item,origin,allies))
    .sort((a,b) => origin.getRangeTo(a)-origin.getRangeTo(b) || a.id.localeCompare(b.id))[0];
}

function eligible(item: Structure,origin: RoomPosition,allies: readonly string[]): boolean {
  if (item.structureType === STRUCTURE_CONTROLLER || item.hits <= 0) return false;
  const structure = item as Partial<OwnedStructure>;
  if (structure.my || item.room.controller?.my) return origin.isEqualTo(item.pos) && (!structure.owner || structure.my === true);
  const owner = structure.owner?.username ?? controllerUser(item.room.controller);
  return !owner || !allies.includes(owner);
}

function controllerUser(controller: StructureController | undefined) {
  return controller?.owner?.username ?? controller?.reservation?.username;
}
