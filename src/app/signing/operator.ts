import { createSpawnQueue } from '../../features/population/spawn-queue';
import { createControllerSigns,signOwner,validSignText } from '../../features/operator/controller-signs';
import type { StatePort } from '../../persistence/versioned-state';

export function createSignOperator(state: StatePort) {
  const signs = createControllerSigns(state);
  return {
    inspectSigns: signs.read,
    cancelSign(home: string,target: string) {
      if (Game.rooms[home]?.controller?.my !== true || !signs.settle(home,target,'cancelled')) return false;
      if (state.read('spawning/' + home) !== undefined) createSpawnQueue(state,home).cancelOwners(new Set([signOwner(home,target)]));
      return true;
    },
    processSignFlag(home: string,text = 'I will claim this soon') {
      if (!Game.rooms[home]?.controller?.my || !validSignText(text)) return 'invalid';
      const flag = Game.flags.Sign;
      if (!flag) return 'missing-marker';
      const { roomName: target,x,y } = flag.pos;
      const view = Game.rooms[target];
      if (view && !view.controller) return 'no-controller';
      if (view?.controller?.sign || view?.controller?.reservation) return 'unavailable';
      return signs.queue({ home,target,text,x,y,status: 'pending' });
    },
  };
}
