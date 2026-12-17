import type { StatePort } from '../../persistence/versioned-state';
import { createExpansionRequests } from '../../features/operator/expansion-requests';
import type { ExpansionRequest } from '../../features/operator/expansion-requests';
import { expansionSpawn } from './bootstrap-workers';
import { ownsRoom, targetAvailable } from './controller';

export function createExpansionOperator(state: StatePort) {
  const requests = createExpansionRequests(state);
  return {
    inspectClaims: () => requests.read().filter(item => !item.bootstrap),
    inspectBootstrap: () => requests.read().filter(item => item.bootstrap),
    cancelClaim(home: string,target: string) { return ownsRoom(home) && requests.remove(home,target); },
    processClaimFlags() {
      return Object.values(Game.flags).filter(flag => /^(CreateRoom|NewSpawn):/.test(flag.name))
        .sort((a,b) => a.name.localeCompare(b.name)).map(flag => ({ flag: flag.name,status: apply(flag) }));
    },
  };

  function apply(flag: Flag) {
    const [kind,home,...tokens] = flag.name.split(':');
    if (!home || !ownsRoom(home) || home === flag.pos.roomName) return 'invalid-sponsor';
    const { roomName: target,x,y } = flag.pos;
    const options = markerOptions(tokens,target);
    if (!options) return 'invalid-option';
    const request = { home,target,x,y,...options };
    const accepted = kind === 'NewSpawn' ? newSpawnRequest(request) : targetAvailable(request) ? request : undefined;
    if (!accepted) return 'unavailable-target';
    const status = requests.add(accepted);
    if (status === 'queued' || status === 'existing') flag.remove();
    return status;
  }
}

function newSpawnRequest(request: ExpansionRequest): ExpansionRequest | undefined {
  const controller = Game.rooms[request.target]?.controller;
  if (!controller?.my || expansionSpawn(request.target)) return;
  return { ...request,x: controller.pos.x,y: controller.pos.y,bootstrap: true };
}

function markerOptions(tokens: readonly string[],target: string) {
  if (tokens.some(token => !['Override','OverrideClaim','AutoExpand',target].includes(token))) return;
  return { automatic: tokens.includes('AutoExpand'),override: tokens.includes('Override') || tokens.includes('OverrideClaim') };
}
