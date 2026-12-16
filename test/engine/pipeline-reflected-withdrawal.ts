import { createNativePaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation';
import { observedOpeningBookings } from '../../src/app/remotes/startup/projection/motion/opening-bookings';
import { createTransferJournal } from '../../src/features/logistics/transfer-journal';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import type { RuntimeConfig } from '../../src/config/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { pipelinePaidContexts } from './pipeline-paid-contexts';
import { observePaidMotionQuote } from './pipeline-paid-motion-project';

interface ReflectedMemory extends Memory { pipelineReflectedWithdrawal?: ReturnType<typeof probe> }

export function observeReflectedWithdrawal(state: StatePort,config: Readonly<RuntimeConfig>): void {
  const memory = Memory as ReflectedMemory;
  if (memory.pipelineReflectedWithdrawal) return;
  const candidate = Object.values(Game.creeps).find(creep => hasPendingWithdrawal(state,creep));
  if (!candidate) return;
  const report = probe(state,config,candidate.name);
  if (report) memory.pipelineReflectedWithdrawal = report;
}

function hasPendingWithdrawal(state: StatePort,creep: Creep): boolean {
  if (remoteFleetIdentity(creep.memory.population?.owner ?? '')?.kind !== 'courier' || creep.store.energy === 0) return false;
  const journal = createTransferJournal(state,creep.id).peek();
  return journal?.acknowledged === false && journal.attempt?.kind === 'withdraw' && journal.attempt.tick === Game.time-1;
}

function probe(state: StatePort,config: Readonly<RuntimeConfig>,name: string) {
  const group = pipelinePaidContexts(state,config,() => true)?.find(group => group.cohort.workers.some(worker => worker.request === name));
  const paid = group?.cohort.workers.find(worker => worker.request === name);
  if (!group || !paid) return undefined;
  const quote = observePaidMotionQuote(state,group,config);
  if (quote.status !== 'complete' || quote.facts.station.facts.status !== 'ready') return undefined;
  const station = quote.facts.station.facts;
  if (station.energy <= station.availableEnergy) return undefined;
  const compiled = createNativePaidCourierContinuation(state)({ ...group,paid },config,{ blocked: [] });
  if (compiled.status !== 'ready' || compiled.compilation.basis.reflectedEffect?.kind !== 'withdraw') return undefined;
  const bound = observedOpeningBookings(state,quote,[compiled.compilation]);
  if (!bound || bound.restoredStock <= 0) return undefined;
  return { tick: Game.time,source: group.cohort.source,name,station,cargo: compiled.compilation.initial.energy,
    effect: compiled.compilation.basis.reflectedEffect,restoredStock: bound.restoredStock,
    pickupBooking: bound.paid[0]?.opening.pickupBooking ?? null };
}
