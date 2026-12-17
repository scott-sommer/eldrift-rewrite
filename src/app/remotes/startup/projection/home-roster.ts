import { createRemoteFleetStore } from '../../../../features/remotes/fleet/store';
import { spawnQueueSchema } from '../../../../features/population/spawn-schema';
import { stateKey } from '../../../../persistence/state-key';
import { peekState } from '../../../../persistence/versioned-state';
import type { StatePort } from '../../../../persistence/versioned-state';

/** Queue and fleet facts are home-wide. The observation cannot cross a native tick. */
export function observeStartupHomeRoster(state: StatePort,home: string) {
  return {
    home,tick: Game.time,
    profiles: createRemoteFleetStore(state,home).read().actors,
    queued: peekState(state,stateKey('spawning',home),spawnQueueSchema(home))?.requests ?? [],
  };
}

export type StartupHomeRoster = ReturnType<typeof observeStartupHomeRoster>;
