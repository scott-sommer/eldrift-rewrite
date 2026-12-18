import { framedIdentity } from '../../core/framed-identity';
import { draftRevision } from './draft-revision';
import { prepareRouteCosts } from './draft-route-costs';
import type { DraftRouteCostsInput } from './draft-route-costs';

export function prepareDraftRouteStep(input: DraftRouteCostsInput,searchRevision: string) {
  const prepared = prepareRouteCosts(input);
  return { ...prepared,revision: framedIdentity(['draft-route-v2',
    draftRevision(input,searchRevision,prepared.costs),JSON.stringify([input.serviceWeights,input.hauling])]) };
}

export type DraftRouteProvider = typeof prepareDraftRouteStep;

/** One static route preparation per room. Changing geometry, targets, or policy invalidates it. */
export function createDraftRouteCache(prepare: DraftRouteProvider = prepareDraftRouteStep): DraftRouteProvider {
  let saved: { key: string; prepared: ReturnType<DraftRouteProvider> } | undefined;
  return (input,revision) => {
    const key = JSON.stringify([revision,input.entries,input.storage,input.observation,input.limits,input.serviceWeights,input.hauling]);
    if (saved?.key !== key) saved = { key,prepared: prepare(input,revision) };
    return saved.prepared;
  };
}
