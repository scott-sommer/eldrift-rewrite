import type { createNativeDispatch } from './native-dispatch';
import type { RoomFeature } from './runtime-model';

const marker = /^Safe[0-9]*:([1-9][0-9]?)$/;

export function createNativeSafeMode(dispatch: ReturnType<typeof createNativeDispatch>): RoomFeature {
  return { id: 'safe-mode-flags',scope: 'owned',urgency: 'urgent',interval: 1,run({ room }) {
    if (!room.threats.length) return;
    const live = Game.rooms[room.name], controller = live?.controller;
    if (!live || !controller?.my || !safeModeReady(controller)) return;
    const flags = safeMarkers(live.name);
    if (!flags.length) return;
    const threats = new Set(room.threats.map(unit => unit.id));
    const hostiles = live.find(FIND_HOSTILE_CREEPS).filter(creep => threats.has(creep.id));
    if (flags.some(({ position,range }) => hostiles.some(creep => position.getRangeTo(creep) < range))) {
      dispatch.controllers.activateSafeMode(controller,'safe-mode-flags:' + live.name);
    }
  } };
}

function safeModeReady(controller: StructureController) {
  return controller.safeModeAvailable > 0 && !controller.safeMode && !controller.safeModeCooldown && !controller.upgradeBlocked;
}

function safeMarkers(room: string) {
  return Object.values(Game.flags).flatMap(flag => {
    if (flag.pos.roomName !== room) return [];
    const match = marker.exec(flag.name), range = Number(match?.[1]);
    return match && range <= 50 ? [{ position: flag.pos,range }] : [];
  });
}
