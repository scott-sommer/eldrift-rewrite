import { legacyFlagHome } from '../core/geometry/legacy-flag-name';
import { classifyIntelRoom } from '../features/intel/classification';
import { createManualMineStore } from '../features/operator/manual-mines';
import { createRemoteAssignmentStore } from '../features/remotes/assignment-store';
import type { StatePort } from '../persistence/versioned-state';
import type { RuntimeConfig } from '../config/model';
import { requestExpeditionVision } from './expeditions/vision';

const owns = (home: string) => Game.rooms[home]?.controller?.my === true;
export function legacyMineVision(home: string) {
  const rooms = Object.values(Game.flags).filter(flag => legacyFlagHome('Mine',flag.name) === home && !Game.rooms[flag.pos.roomName])
    .map(flag => flag.pos.roomName);
  return [...new Set(rooms)].sort();
}

export function createNativeRemoteFlags(state: StatePort) {
  const mines = createManualMineStore(state);
  const assignments = createRemoteAssignmentStore(state);
  return {
    processMiningFlags(home?: string,config?: Readonly<RuntimeConfig>) {
      return Object.values(Game.flags).filter(flag => flag.name.startsWith('Mine')).sort((a,b) => a.name.localeCompare(b.name))
        .flatMap(flag => {
          const sponsor = legacyFlagHome('Mine',flag.name);
          if (home !== undefined && sponsor !== home) return [];
          const status = sponsor && owns(sponsor) ? processMine(flag,sponsor,config) : 'refused';
          return [{ flag: flag.name,status }];
        });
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
    const current = assignments.owner(room,Game.time);
    if (current && current.home !== home) return 'conflict';
    const source = miningSource(flag);
    if (typeof source === 'string') return source;
    return acceptMine(flag,{ home,room,source: source.id });
  }
  function acceptMine(flag: Flag,request: Parameters<typeof mines.add>[0]) {
    const result = mines.add(request);
    if (result === 'queued' || result === 'existing') flag.remove();
    return result;
  }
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
