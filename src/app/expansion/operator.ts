import type { StatePort } from '../../persistence/versioned-state';
import { createExpansionRequests } from '../../features/operator/expansion-requests';
import { ownsRoom, targetAvailable } from './controller';

export function createExpansionOperator(state: StatePort) {
  const requests = createExpansionRequests(state);
  return {
    inspectClaims: () => requests.read().filter(item => !item.bootstrap),
    inspectBootstrap: () => requests.read().filter(item => item.bootstrap),
    cancelClaim(home: string,target: string) { return ownsRoom(home) && requests.remove(home,target); },
    processClaimFlags() {
      return Object.values(Game.flags).filter(flag => flag.name.startsWith('CreateRoom:'))
        .sort((a,b) => a.name.localeCompare(b.name)).map(flag => ({ flag: flag.name,status: apply(flag) }));
    },
  };

  function apply(flag: Flag) {
    const [,home,...tokens] = flag.name.split(':');
    if (!home || !ownsRoom(home) || home === flag.pos.roomName) return 'invalid-sponsor';
    const { roomName: target,x,y } = flag.pos;
    if (tokens.some(token => !['Override','OverrideClaim','AutoExpand',target].includes(token))) return 'invalid-option';
    const request = { home,target,x,y,automatic: tokens.includes('AutoExpand'),
      override: tokens.includes('Override') || tokens.includes('OverrideClaim') };
    if (!targetAvailable(request)) return 'unavailable-target';
    const status = requests.add(request);
    if (status === 'queued' || status === 'existing') flag.remove();
    return status;
  }
}
