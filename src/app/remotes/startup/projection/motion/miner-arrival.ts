import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createIntelStore } from '../../../../../features/intel/store';
import { measureRemoteLeg } from '../../../assessment/travel';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { StartupMinerArrival } from '../incumbents';
import type { NativeMotionQuote } from './model';

/** Estimate service readiness from the observed paid miner's position and its remaining fatigue. */
export interface PaidMinerApproach { names: readonly string[]; maximumOps: number }
export function observePaidMinerArrival(state: StatePort,quote: NativeMotionQuote,paid: PaidMinerApproach | undefined,guard: () => boolean,snapshots = createMatrixSnapshots()): StartupMinerArrival | undefined {
  if (!paid?.names.length) return undefined;
  const admitted = new Set(paid.names),intel = createIntelStore(state);
  return worker => {
    if (!admitted.has(worker.name) || !quote.rooms.includes(worker.position.room) || !guard()) return undefined;
    const body = worker.body.map(part => part.type);
    const leg = measureRemoteLeg({ intel: room => intel.peek(room,quote.observedAt).record },
      { origin: worker.position,destination: quote.plan.station,body,load: worker.energy,range: 0,clock: 'action' },[...quote.rooms],paid.maximumOps,snapshots,guard);
    if (leg.status !== 'complete' || !guard()) return undefined;
    return leg.ticks+Math.ceil(worker.fatigue/(2*body.filter(part => part === 'move').length));
  };
}
