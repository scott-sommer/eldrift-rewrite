import type { StatePort } from '../../../persistence/versioned-state';
import { classifyIntelRoom } from '../../../features/intel/classification';
import { createManualMineStore } from '../../../features/operator/manual-mines';
import { createManualReservationStore } from '../../../features/operator/manual-reservations';
import { createVassalStore } from '../../../features/operator/vassals';
import { createRemoteAssignmentStore } from '../../../features/remotes/assignment-store';
import { room } from '../../../features/remotes/assignment-validation';

export function createVassalOperator(state: StatePort) {
  const vassals = createVassalStore(state);
  const assignments = createRemoteAssignmentStore(state);
  const mines = createManualMineStore(state), reserves = createManualReservationStore(state);
  const owns = (home: string) => Game.rooms[home]?.controller?.my === true;
  function register(flag: Flag,home: string,remote: string | undefined) {
    if (!validMarker(flag,home,remote) || !owns(home)) return 'refused';
    if (Game.rooms[remote]?.controller?.owner || classifyIntelRoom(remote).keeper) return 'unavailable';
    const current = assignments.owner(remote,Game.time);
    if (current && current.home !== home) return 'conflict';
    if ([...mines.read(),...reserves.read()].some(item => item.room === remote && item.home !== home)) return 'conflict';
    return vassals.add({ home,room: remote });
  }
  return {
    processVassals(home?: string) {
      return Object.values(Game.flags).filter(flag => flag.name.startsWith('Vassal:')).sort((a,b) => a.name.localeCompare(b.name))
        .flatMap(flag => {
          const [,sponsor,remote,...extra] = flag.name.split(':');
          if (home !== undefined && sponsor !== home) return [];
          const status = sponsor && extra.length === 0 ? register(flag,sponsor,remote) : 'refused';
          return [{ flag: flag.name,status }];
        });
    },
    inspectVassals(home?: string) { return vassals.read().filter(item => home === undefined || item.home === home); },
    resetVassal(home: string,remote: string) { return owns(home) && vassals.reset(home,remote); },
    removeVassal(home: string,remote: string) { return owns(home) && vassals.remove(home,remote); },
  };
}

function validMarker(flag: Flag,home: string,remote: string | undefined): remote is string {
  return room(home) && room(remote) && flag.pos.roomName === remote && remote !== home;
}
