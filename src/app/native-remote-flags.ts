import { createVassalOperator } from './remotes/management/vassal-operator';
import { createVassalStore } from '../features/operator/vassals';
import { legacyFlagHome } from '../core/geometry/legacy-flag-name';
import { classifyIntelRoom } from '../features/intel/classification';
import { createManualReservationStore } from '../features/operator/manual-reservations';
import { validScoutRoom } from '../features/intel/scout-validation';
import { createManualMineStore } from '../features/operator/manual-mines';
import { createRemoteAssignmentStore } from '../features/remotes/assignment-store';
import type { StatePort } from '../persistence/versioned-state';
import type { RuntimeConfig } from '../config/model';
import { requestExpeditionVision } from './expeditions/vision';

const owns = (home: string) => Game.rooms[home]?.controller?.my === true;
export function legacyRemoteFlagVision(home: string) {
  const rooms = Object.values(Game.flags).filter(flag => [legacyFlagHome('Mine',flag.name),legacyFlagHome('Reserve',flag.name)].includes(home) && !Game.rooms[flag.pos.roomName])
    .map(flag => flag.pos.roomName);
  return [...new Set(rooms)].sort();
}

export function createNativeRemoteFlags(state: StatePort) {
  const mines = createManualMineStore(state), reservations = createManualReservationStore(state);
  const assignments = createRemoteAssignmentStore(state);
  const vassals = createVassalStore(state);
  function conflictingSponsor(room: string,home: string) {
    const owner = assignments.owner(room,Game.time);
    return !!owner && owner.home !== home || vassals.read().some(item => item.room === room && item.home !== home);
  }
  return {
    ...createVassalOperator(state),
    processMiningFlags(home?: string,config?: Readonly<RuntimeConfig>) {
      return processFlags('Mine',home,(flag,sponsor) => processMine(flag,sponsor,config));
    },
    processReserveFlags(home?: string,config?: Readonly<RuntimeConfig>) {
      return processFlags('Reserve',home,(flag,sponsor) => processReserve(flag,sponsor,config));
    },
    addReservation(room: string,home: string) { return requestReservation(room,home); },
    inspectReservations(home: string) { return reservations.read().filter(item => item.home === home); },
    removeReservation(room: string) {
      const saved = reservations.read().find(item => item.room === room);
      return !!saved && owns(saved.home) && reservations.remove(saved.home,room);
    },
    inspectMining(home: string) { return mines.read().filter(entry => entry.home === home); },
    removeMining(home: string,source: string) { return owns(home) && mines.remove(home,source); },
  };
  function processMine(flag: Flag,home: string,config: Readonly<RuntimeConfig> | undefined) {
    const room = flag.pos.roomName;
    if (room === home || classifyIntelRoom(room).keeper) return 'unsupported';
    const view = Game.rooms[room];
    if (!view) {
      if (config) requestExpeditionVision(state,{ owner: 'mine-flags',id: room,home,room,expiresAt: Game.time+50 },config);
      return 'awaiting-vision';
    }
    if (!availableRemote(view,home)) return 'unavailable';
    if (conflictingSponsor(room,home)) return 'conflict';
    if (reservations.read().some(item => item.room === room && item.home !== home)) return 'conflict';
    const source = miningSource(flag);
    if (typeof source === 'string') return source;
    return acceptMine(flag,{ home,room,source: source.id });
  }
  function requestReservation(room: string,home: string) {
    if (!validReservationTarget(room,home)) return 'refused';
    const view = Game.rooms[room];
    if (view && (!view.controller || !availableRemote(view,home))) return 'unavailable';
    if (conflictingSponsor(room,home)) return 'conflict';
    if (mines.read().some(item => item.room === room && item.home !== home)) return 'conflict';
    return reservations.add({ room,home });
  }
  function processReserve(flag: Flag,home: string,config: Readonly<RuntimeConfig> | undefined) {
    const room = flag.pos.roomName, view = Game.rooms[room];
    if (!view) {
      if (config) requestExpeditionVision(state,{ owner: 'reserve-flags',id: room,home,room,expiresAt: Game.time+50 },config);
      return 'awaiting-vision';
    }
    if (!view.controller?.pos.isEqualTo(flag.pos)) return 'invalid-controller';
    const status = requestReservation(room,home);
    if (status === 'queued' || status === 'existing') flag.remove();
    return status;
  }
  function acceptMine(flag: Flag,request: Parameters<typeof mines.add>[0]) {
    const result = mines.add(request);
    if (result === 'queued' || result === 'existing') flag.remove();
    return result;
  }
}

function processFlags(kind: 'Mine' | 'Reserve',home: string | undefined,apply: (flag: Flag,home: string) => string) {
  return Object.values(Game.flags).filter(flag => flag.name.startsWith(kind)).sort((a,b) => a.name.localeCompare(b.name))
    .flatMap(flag => {
      const sponsor = legacyFlagHome(kind,flag.name);
      if (home !== undefined && sponsor !== home) return [];
      return [{ flag: flag.name,status: sponsor && owns(sponsor) ? apply(flag,sponsor) : 'refused' }];
    });
}

function validReservationTarget(room: string,home: string) {
  return validScoutRoom(room) && room !== home && owns(home) && !classifyIntelRoom(room).keeper;
}

function availableRemote(view: Room,home: string) {
  const controller = view.controller;
  const reservedBy = controller?.reservation?.username;
  return !controller?.owner && (!reservedBy || reservedBy === Game.rooms[home]?.controller?.owner?.username);
}

function miningSource(flag: Flag): Source | 'unsupported' | 'invalid-source' {
  const source = flag.pos.lookFor(LOOK_SOURCES)[0];
  if (source) return source;
  return flag.pos.lookFor(LOOK_MINERALS).length ? 'unsupported' : 'invalid-source';
}
