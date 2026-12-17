import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createIntelStore } from '../../../../../features/intel/store';
import { prepareRemoteLeg } from '../../../assessment/travel';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { StartupMinerArrival } from '../incumbents';
import { withinRange } from '../../../../../capabilities/movement/path-model';
import type { StartupWorkerFacts } from '../../facts-model';
import type { NativeMotionQuote } from './model';

/** Estimate service readiness from the observed paid miner's position and its remaining fatigue. */
export interface PaidMinerApproach { names: readonly string[]; maximumOps: number }
export function preparePaidMinerArrival(state: StatePort,quote: NativeMotionQuote,paid: PaidMinerApproach | undefined,
  guard: () => boolean,snapshots = createMatrixSnapshots()) {
  const admitted = new Set(paid?.names),intel = createIntelStore(state);
  const workers = quote.facts.workers.filter(worker => admitted.has(worker.name) &&
    quote.rooms.includes(worker.position.room) && !withinRange(worker.position,quote.plan.station,0));
  const pending = paid ? workers.map(worker => [worker.name,prepareArrival(worker,quote,paid.maximumOps,
    { intel: room => intel.peek(room,quote.observedAt).record },guard,snapshots)] as const) : [];
  return function* measure(admit: () => boolean): Generator<void,StartupMinerArrival> {
    const arrivals = new Map<string,number>();
    for (const [name,search] of pending) {
      const arrival = search(admit);
      if (arrival !== undefined) arrivals.set(name,arrival);
      yield;
    }
    return worker => arrivals.get(worker.name);
  };
}

function prepareArrival(worker: StartupWorkerFacts,quote: NativeMotionQuote,maximumOps: number,
  context: Parameters<typeof prepareRemoteLeg>[0],guard: () => boolean,snapshots: ReturnType<typeof createMatrixSnapshots>) {
  const body = worker.body.map(part => part.type),fatigue = worker.fatigue;
  const prepared = prepareRemoteLeg(context,{ origin: worker.position,destination: quote.plan.station,
    body,load: worker.energy,range: 0,clock: 'action' },quote.rooms,maximumOps,snapshots,guard);
  return (admit: () => boolean) => {
    if (prepared.status !== 'ready') return undefined;
    const leg = prepared.measure(admit);
    if (leg.status !== 'complete' || !admit()) return undefined;
    return leg.ticks+Math.ceil(fatigue/(2*body.filter(part => part === 'move').length));
  };
}
