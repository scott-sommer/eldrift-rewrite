import { prepareCollectionDetours } from './collection-detour';
import { prepareDepotDetours } from './depot-detour';
import type { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import type { StartupHomeProjectInput } from '../../../../../capabilities/economy/startup/home/model';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { NativeMotionQuote } from './model';

type Peers = Parameters<typeof prepareCollectionDetours>[3];

export function prepareJointDetours(state: StatePort,input: StartupHomeProjectInput,quote: NativeMotionQuote,peers: Peers,
  maximumOps: number,guard: () => boolean,snapshots: ReturnType<typeof createMatrixSnapshots>) {
  const depotRooms = [...new Set(input.sources.flatMap(source => source.motion.routes.map(route => route.empty.origin.room)))];
  const depot = prepareDepotDetours(state,depotRooms,snapshots);
  const selected = quote.plan.source;
  const source = input.sources.find(item => item.id === selected);
  const collection = source && prepareCollectionDetours(state,quote,source.motion,peers,maximumOps,guard,snapshots);
  return (admit: () => boolean,captured = input) => bindJointDetours(captured,selected,depot,collection,admit);
}

export type JointDetourStages = ReturnType<typeof bindJointDetours>;
export function finishJointDetours(assembly: JointDetourStages,guard: () => boolean): StartupHomeProjectInput | undefined {
  while (guard()) {
    const stage = assembly.next();
    if (stage.done) return stage.value;
  }
  return undefined;
}

export type ObserveJointDetours = (begin: (captured: StartupHomeProjectInput) => JointDetourStages,input: StartupHomeProjectInput,observedAt: number) => void;

function* bindJointDetours(input: StartupHomeProjectInput,selected: string,depot: ReturnType<typeof prepareDepotDetours>,
  collection: ReturnType<typeof prepareCollectionDetours>,guard: () => boolean) {
  const sources: StartupHomeProjectInput['sources'][number][] = [];
  for (const source of input.sources) {
    const motion = source.id === selected && collection ? yield* collection(guard,source.motion) : source.motion;
    sources.push({ ...source,motion: depot(motion,guard) });
    yield;
  }
  return { ...input,sources };
}
