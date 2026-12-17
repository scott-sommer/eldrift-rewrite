import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';
import type { createSharedStartupPlanningJob } from '../../../../features/remotes/startup/planning/home-job';

type Planner = ReturnType<typeof createSharedStartupPlanningJob>;
type Command = Parameters<Planner['advance']>[0];

export function jointBirthDeadline(input: StartupHomeProjectInput,source: string,observedAt: number): number | undefined {
  const requests = new Set(input.sources.find(group => group.id === source)?.requests);
  const first = Math.min(...input.spawning.requests.filter(request => requests.has(request.id)).map(request => request.readyAt));
  return Number.isSafeInteger(first) && first > 0 ? observedAt+first : undefined;
}

/** Owns the optimistic revision and deadline of one cooperative forecast scratch job. */
export function createJointForecast(planner: Planner,input: StartupHomeProjectInput,source: string,observedAt: number,binding: string,expiresAt?: number) {
  const birth = jointBirthDeadline(input,source,observedAt);
  if (birth === undefined) return undefined;
  const deadline = Math.min(birth,expiresAt ?? birth);
  if (deadline <= observedAt) return undefined;
  let revision = planner.read().revision,clock = observedAt-1;
  let status: 'opening' | 'planning' | 'complete' | 'closed' = 'opening';
  const begin = planner.beginStart(revision,{ binding,observedAt,expiresAt: deadline-1 },input);

  function open(tick: number,guard: () => boolean) {
    if (status !== 'opening' || tick <= clock) return deferred('admission');
    clock = tick;
    if (tick >= deadline) { status = 'closed'; return deferred('expired'); }
    const result = begin(tick,guard);
    if (result.status === 'saved') { revision = result.revision; status = 'planning'; }
    else if (result.reason !== 'admission') status = 'closed';
    return result;
  }

  function advance(current: Planner,tick: number,frames: number,guard: () => boolean) {
    if (status !== 'planning' || tick <= clock) return deferred('admission');
    clock = tick;
    if (tick >= deadline) return deferred('expired');
    const progress = current.advance(command(tick),frames,guard);
    if (progress.status === 'deferred') return progress;
    if (progress.frames > 0) revision++;
    if (progress.status === 'complete') status = 'complete';
    return progress;
  }

  function command(tick: number): Command { return { revision,tick,binding }; }
  return { deadline,open,advance,revision: () => revision,
    result(current: Planner,tick: number) {
      return status === 'complete' && tick < deadline ? current.result(command(tick)) : undefined;
    },
    withdraw(current: Planner,tick: number) {
      if (status === 'closed' || status === 'opening') { status = 'closed'; return false; }
      status = 'closed';
      return current.withdraw(command(tick));
    },
  };
}

function deferred(reason: 'admission' | 'expired') { return { status: 'deferred' as const,reason }; }
