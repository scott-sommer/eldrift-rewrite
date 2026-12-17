import type { StatePort } from '../../src/persistence/versioned-state';

export interface DeadlineSliceCpu {
  stateRead: number;
  stateWrite: number;
  firstGuard: number | null;
  lastGuard: number | null;
  afterLastGuard: number | null;
}

export function createJointDeadlineProfiler(state: StatePort) {
  let timing: DeadlineSliceCpu | undefined;
  const port: StatePort = {
    ...(state.detachedReads ? { detachedReads: true as const } : {}),
    read(key) {
      if (!timing) return state.read(key);
      const start = Game.cpu.getUsed(),value = state.read(key);
      timing.stateRead += Game.cpu.getUsed()-start;
      return value;
    },
    write(key,value) {
      measureWrite(() => state.write(key,value));
    },
    ...(state.writeValidated ? {
      writeValidated(key,value,validate) {
        measureWrite(() => state.writeValidated!(key,value,validate));
      },
    } satisfies Pick<StatePort,'writeValidated'> : {}),
  };
  function measureWrite(write: () => void): void {
    const start = Game.cpu.getUsed();
    write();
    if (timing) timing.stateWrite += Game.cpu.getUsed()-start;
  }
  function sample(start: number,recovered: boolean) {
    const current = { stateRead: 0,stateWrite: 0,firstGuard: null,lastGuard: null,afterLastGuard: null } as DeadlineSliceCpu;
    timing = current;
    let checks = 0;
    return {
      guard() {
        const elapsed = Game.cpu.getUsed()-start;
        current.firstGuard ??= elapsed;
        current.lastGuard = elapsed;
        return elapsed < 2.9 && (!recovered || checks++ === 0);
      },
      finish(cpu: number): DeadlineSliceCpu {
        timing = undefined;
        if (current.lastGuard !== null) current.afterLastGuard = cpu-current.lastGuard;
        return current;
      },
    };
  }
  return { port,sample };
}
