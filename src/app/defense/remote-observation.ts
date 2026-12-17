import { classifyIntelRoom } from '../../features/intel/classification';
import { invaderPressure } from '../../features/defense/remote-response';
import type { RemoteResponseKind } from '../../features/defense/remote-response';

export interface RemoteContact {
  kind: RemoteResponseKind;
  pressure: number;
  healing: boolean;
  targets: (Creep | StructureInvaderCore)[];
}

export function observeRemoteContact(room: Room,allies: readonly string[],username: string): RemoteContact | undefined {
  const controller = room.controller;
  const enemies = room.find(FIND_HOSTILE_CREEPS).filter(unit => !allies.includes(unit.owner.username));
  if (controller?.my) return;
  if (classifyIntelRoom(room.name).keeper) return enemies.length ? contact('keeper') : undefined;
  if (foreignControl(controller,username) || enemies.some(unit => unit.owner.username !== 'Invader')) return contact('player');
  const invaders = enemies.filter(unit => unit.owner.username === 'Invader');
  if (invaders.length) {
    const parts = invaders.map(unit => ({ attack: unit.getActiveBodyparts(ATTACK),ranged: unit.getActiveBodyparts(RANGED_ATTACK),
      heal: unit.getActiveBodyparts(HEAL),work: unit.getActiveBodyparts(WORK),claim: unit.getActiveBodyparts(CLAIM) }));
    return { kind: 'invader',pressure: invaderPressure(parts),healing: parts.some(unit => unit.heal > 0),targets: invaders };
  }
  const cores = room.find(FIND_HOSTILE_STRUCTURES).filter((structure): structure is StructureInvaderCore =>
    structure.structureType === STRUCTURE_INVADER_CORE);
  if (cores.length) return contact('core',cores.filter(core => !core.ticksToDeploy));
}

function foreignControl(controller: StructureController | undefined,username: string) {
  const occupier = controller?.owner?.username ?? controller?.reservation?.username;
  return occupier !== undefined && occupier !== username && occupier !== 'Invader';
}

function contact(kind: RemoteResponseKind,targets: RemoteContact['targets'] = []): RemoteContact {
  return { kind,pressure: 0,healing: false,targets };
}
