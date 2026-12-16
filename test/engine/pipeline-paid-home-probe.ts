import { probePaidMotionProject } from './pipeline-paid-motion-project';
import { probeProductiveCash } from './pipeline-paid-financial-probe';
import { snapshotPipelinePaidRecovery } from './pipeline-paid-recovery-probe';
import { probePaidHaulingSeed } from './pipeline-paid-hauling-probe';
import type { PaidHaulingSeedProbe } from './pipeline-paid-hauling-probe';
import { createNativePaidHomeObservation } from '../../src/app/remotes/startup/home-observation/native';
import { pipelinePaidContexts } from './pipeline-paid-contexts';
import type { StatePort } from '../../src/persistence/versioned-state';
import type { RuntimeConfig } from '../../src/config/model';
import type { PaidHomeObservationResult } from '../../src/app/remotes/startup/home-observation/model';
interface HomeMemory extends Memory { pipelinePaidHomeSnapshots?: { tick: number; result: PaidHomeObservationResult; seed: PaidHaulingSeedProbe | null; cash?: ReturnType<typeof probeProductiveCash>; paidMotion?: ReturnType<typeof probePaidMotionProject> }[] }
/** After activated-route observation, before any actor/clearance dispatch. */
export function snapshotPipelinePaidHome(state: StatePort,config: Readonly<RuntimeConfig>): void {
  const memory = Memory as HomeMemory;
  snapshotPipelinePaidRecovery(state,config,memory.pipelinePaidHomeSnapshots?.[0]?.result);
  if (Game.time < 150 || Game.time > 155) return;
  const readOnly: StatePort = { read: key => state.read(key),write() { throw new Error('Home snapshot wrote owner state'); } };
  const groups = pipelinePaidContexts(readOnly,config,() => true); if (!groups) throw new Error('Home snapshot missing qualified paid groups');
  const result = createNativePaidHomeObservation(readOnly,{ availableEnergy: (_home,energy) => energy })({ home: 'W0N1',endpoint: groups[0]!.cohort.endpoint,groups,requireActivated: true });
  const cash = Game.time === 154 && result.status === 'ready' ? probeProductiveCash(result.observation) : undefined;
  const paidMotion = Game.time === 154 && result.status === 'ready' ? probePaidMotionProject(readOnly,groups[0]!,config) : undefined;
  (memory.pipelinePaidHomeSnapshots ??= []).push({ tick: Game.time,result,seed: result.status === 'ready' ? probePaidHaulingSeed(result.observation) : null,...(cash ? { cash } : {}),...(paidMotion ? { paidMotion } : {}) });
}
