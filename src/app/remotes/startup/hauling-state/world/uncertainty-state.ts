import { stateKey } from '../../../../../persistence/state-key';
import { schema as uncertaintySchema } from '../../../../../features/logistics/uncertainty';
import { validateTransferIncidents } from '../../recovery-observation/incidents';
export { validateTransferIncidents } from '../../recovery-observation/incidents';
import { peekState } from '../../../../../persistence/versioned-state';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { HomeHaulingInput } from './model';
/** Historical uncertainty is evidence, not income; validate it even when no task remains. */
export function validateHomeTransferIncidents(input: HomeHaulingInput,state: StatePort,nextTick: number): void {
  const units = input.sources.flatMap(source => [...source.miners.map(miner => miner.observation.unit),...source.couriers.map(courier => courier.opening.observed.unit)]);
  for (const recovery of input.recovery ?? []) units.push(recovery.capture.unit);
  for (const unit of units) {
    const incidents = peekState(state,stateKey('logistics-uncertainty',unit),uncertaintySchema);
    validateTransferIncidents(incidents,unit,nextTick,input.home);
  }
}
