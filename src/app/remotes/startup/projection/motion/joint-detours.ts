import { prepareCollectionDetours } from './collection-detour';
import { prepareDepotDetours } from './depot-detour';
import type { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import type { StartupHomeProjectInput } from '../../../../../capabilities/economy/startup/home/model';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { NativeMotionQuote } from './model';

type Peers = Parameters<typeof prepareCollectionDetours>[2];

export function prepareJointDetours(state: StatePort,quote: NativeMotionQuote,peers: Peers,
  maximumOps: number,guard: () => boolean,snapshots: ReturnType<typeof createMatrixSnapshots>) {
  const depot = prepareDepotDetours(state,[quote.plan.endpoint.deposit.room],snapshots);
  const selected = quote.plan.source;
  const collection = prepareCollectionDetours(state,quote,peers,maximumOps,guard,snapshots);
  return function* measure(admit: () => boolean): Generator<void,JointDetourBinder> {
    const attach = collection ? yield* collection(admit) : undefined;
    return (input: StartupHomeProjectInput,guard: () => boolean) => bindJointDetours(input,selected,depot,attach,guard);
  };
}

export type JointDetourStages = ReturnType<typeof bindJointDetours>;
export type JointDetourMeasurement = ReturnType<ReturnType<typeof prepareJointDetours>>;
export type JointDetourBinder = (input: StartupHomeProjectInput,guard: () => boolean) => JointDetourStages;
export function finishJointDetours<T>(assembly: Generator<void,T>,guard: () => boolean): T | undefined {
  while (guard()) {
    const stage = assembly.next();
    if (stage.done) return stage.value;
  }
  return undefined;
}

export type ObserveJointDetours = (measure: (admit: () => boolean) => JointDetourMeasurement,input: StartupHomeProjectInput,observedAt: number) => void;

function* bindJointDetours(input: StartupHomeProjectInput,selected: string,depot: ReturnType<typeof prepareDepotDetours>,
  collection: ((motion: StartupHomeProjectInput['sources'][number]['motion']) => StartupHomeProjectInput['sources'][number]['motion']) | undefined,guard: () => boolean) {
  const sources: StartupHomeProjectInput['sources'][number][] = [];
  for (const source of input.sources) {
    const motion = source.id === selected && collection ? collection(source.motion) : source.motion;
    sources.push({ ...source,motion: depot(motion,guard) });
    yield;
  }
  return { ...input,sources };
}
