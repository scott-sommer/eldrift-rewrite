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
export function createNativeStartupProjection(state: StatePort, cohorts?: NativeCohortProjection,minerArrival?: StartupMinerArrival,roster?: StartupHomeRoster) {
  const observe = createNativeStartupProjectionInput(state,cohorts,minerArrival,roster);
  return (...args: Parameters<typeof observe>): NativeStartupProjection => {
    const observed = observe(...args);
    if (observed.status === 'ready') createStartupProject(observed.input);
    return observed;
  };
}

/** Capture the scalar inputs so a caller can bind physical motion before opening the project. */
export function createNativeStartupProjectionInput(state: StatePort, cohorts?: NativeCohortProjection,minerArrival?: StartupMinerArrival,roster?: StartupHomeRoster) {
  function prepare(quote: NativeStartupQuote, options: NativeStartupProjectionOptions, guard: () => boolean = () => true) {
    if (!guard()) return { status: 'deferred' as const,reason: 'budget' };
    const reason = startupProjectionRefusal(quote,options); if (reason) return { status: 'deferred' as const,reason };
    quote = cohorts ? copyPlain(quote) : captureScalarQuote(quote);
    options = copyPlain(options);
    const obligations = cohorts?.(quote,options,guard); if (obligations?.status === 'deferred') return obligations;
    const observed = obligations ? { ...quote,facts: { ...quote.facts,workers: [...obligations.workers] } } : quote;
    const home = startupRoster(state,quote.plan.home,roster);
    if (!home) return { status: 'deferred' as const,reason: 'roster-observation' };
    const schedule = startupProjectionSchedule(quote,options,home.queued);
    if (schedule.status === 'deferred') return schedule;
    const captured = startupProjectionInput(quote,options,schedule.requests,undefined);
    return { status: 'prepared' as const,assemble(arrival: StartupMinerArrival | undefined,admit: () => boolean): NativeStartupProjection {
      const incumbents = observeStartupIncumbents(home.profiles,observed,options,arrival);
      if (incumbents.status === 'deferred') return incumbents;
      if (!admit()) return { status: 'deferred',reason: 'budget' };
      const input = snapshotStartupProject({ ...captured,...(incumbents.initial ? { initial: incumbents.initial } : {}) });
      if (obligations?.shared) { input.shared = copyPlain(obligations.shared); input.homeSink.freeCapacity -= sharedSinkCapacity(input.shared); }
      return { status: 'ready',observedAt: quote.observedAt,quoteIdentity: quote.identity,costScope: 'prospective',input };
    } };
  }
  function capture(quote: NativeStartupQuote,options: NativeStartupProjectionOptions,guard: () => boolean = () => true): NativeStartupProjection {
    const prepared = prepare(quote,options,guard);
    return prepared.status === 'prepared' ? prepared.assemble(minerArrival,guard) : prepared;
  }
  return Object.assign(capture,{ prepare });
}


function captureScalarQuote(quote: NativeStartupQuote): NativeStartupQuote {
  const { observedAt,identity,status,operations,plan,legs,facts } = quote;
  return copyPlain({ observedAt,identity,status,operations,plan,facts,legs: legs.map(({ kind,ticks,operations,arrival }) => ({ kind,ticks,operations,arrival })) });
}

function startupRoster(state: StatePort,home: string,roster?: StartupHomeRoster): StartupHomeRoster | undefined {
  if (!roster) return observeStartupHomeRoster(state,home);
  return roster.home === home && roster.tick === Game.time ? roster : undefined;
}
