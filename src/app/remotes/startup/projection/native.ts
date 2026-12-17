import { sharedSinkCapacity } from '../../../../capabilities/economy/startup/shared-validation';
import { observeStartupIncumbents } from './incumbents';
import type { StartupMinerArrival } from './incumbents';
import { createStartupProject } from '../../../../capabilities/economy/startup/project';
import { snapshotStartupProject } from '../../../../capabilities/economy/startup/snapshot';
import { copyPlain } from '../../../../core/plain-data';
import { observeStartupHomeRoster } from './home-roster';
import type { StartupHomeRoster } from './home-roster';
import type { StatePort } from '../../../../persistence/versioned-state';
import { startupProjectionRefusal } from './eligibility';
import { startupProjectionSchedule } from './schedule';
import { startupProjectionInput } from './input';
import type { NativeStartupQuote, NativeStartupProjection, NativeStartupProjectionOptions, NativeCohortProjection } from './model';
/** Initial prospective cohort strategy; refuses current labor/stock it cannot yet represent honestly. */
export function createNativeStartupProjection(state: StatePort, cohorts?: NativeCohortProjection,minerArrival?: StartupMinerArrival) {
  const observe = createNativeStartupProjectionInput(state,cohorts,minerArrival);
  return (...args: Parameters<typeof observe>): NativeStartupProjection => {
    const observed = observe(...args);
    if (observed.status === 'ready') createStartupProject(observed.input);
    return observed;
  };
}

/** Capture the scalar inputs so a caller can bind physical motion before opening the project. */
export function createNativeStartupProjectionInput(state: StatePort, cohorts?: NativeCohortProjection,minerArrival?: StartupMinerArrival,roster?: StartupHomeRoster) {
  return (quote: NativeStartupQuote, options: NativeStartupProjectionOptions, guard: () => boolean = () => true): NativeStartupProjection => {
    if (!guard()) return { status: 'deferred',reason: 'budget' };
    quote = copyPlain(quote); options = copyPlain(options);
    const reason = startupProjectionRefusal(quote,options); if (reason) return { status: 'deferred',reason };
    const obligations = cohorts?.(quote,options,guard); if (obligations?.status === 'deferred') return obligations;
    const observed = obligations ? { ...quote,facts: { ...quote.facts,workers: [...obligations.workers] } } : quote;
    const home = startupRoster(state,quote.plan.home,roster);
    if (!home) return { status: 'deferred',reason: 'roster-observation' };
    const incumbents = observeStartupIncumbents(home.profiles,observed,options,minerArrival); if (incumbents.status === 'deferred') return incumbents;
    const schedule = startupProjectionSchedule(quote,options,home.queued);
    if (schedule.status === 'deferred') return schedule;
    if (!guard()) return { status: 'deferred',reason: 'budget' };
    const input = snapshotStartupProject(startupProjectionInput(quote,options,schedule.requests,incumbents.initial));
    if (obligations?.shared) { input.shared = copyPlain(obligations.shared); input.homeSink.freeCapacity -= sharedSinkCapacity(input.shared); }
    return { status: 'ready',observedAt: Game.time,quoteIdentity: quote.identity,costScope: 'prospective',input };
  };
}


function startupRoster(state: StatePort,home: string,roster?: StartupHomeRoster): StartupHomeRoster | undefined {
  if (!roster) return observeStartupHomeRoster(state,home);
  return roster.home === home && roster.tick === Game.time ? roster : undefined;
}
