import { holdsBoostUnit,terminalBoost } from '../../capabilities/industry/boosts/model';
import type { BoostJob } from '../../capabilities/industry/boosts/model';
import { createBoostRequests } from '../../features/industry/boosts/store';
import { missionPrefix } from '../../features/missions/run-model';
import type { StatePort } from '../../persistence/versioned-state';

export function createMissionBoostGate(state: StatePort) {
  const store = createBoostRequests(state);
  return (units: ReadonlyMap<string,Creep>) => {
    const jobs = store.read();
    const waiting = new Set(jobs.filter(holdsBoostUnit).map(job => job.request.unit));
    const failed = new Set(jobs.filter(requiredFailure).map(job => job.request.unit));
    return {
      waiting: (unit: Creep) => waiting.has(unit.id) || !!unit.memory.industryBoostBirth,
      failed: (unit: Creep) => failed.has(unit.id),
      settle(active: ReadonlySet<string>) {
        for (const job of jobs) {
          const { owner,id,unit } = job.request;
          if (!owner.startsWith(missionPrefix)) continue;
          const retained = active.has(owner) && units.get(owner)?.id === unit;
          if (!retained && !terminalBoost(job) && !job.cancelRequested) store.cancel(owner,id);
          if (shouldAcknowledge(job,retained)) store.acknowledge(owner,id);
        }
      },
    };
  };
}

function requiredFailure(job: BoostJob): boolean {
  return job.request.owner.startsWith(missionPrefix) && job.request.required && terminalBoost(job) && job.status !== 'confirmed';
}

function shouldAcknowledge(job: BoostJob,retained: boolean): boolean {
  return terminalBoost(job) && !job.acknowledged && (!retained || job.status === 'confirmed' || !job.request.required);
}
