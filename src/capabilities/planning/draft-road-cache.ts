import { prepareDraftRoads } from './finish-draft';
import type { FinishDraftInput } from './finish-draft';
import { draftRevision } from './draft-revision';

export function prepareDraftRoadStep(input: FinishDraftInput,searchRevision: string) {
  const prepared = prepareDraftRoads(input);
  return { ...prepared,revision: draftRevision(input,searchRevision,prepared.costs) };
}

export type DraftRoadProvider = typeof prepareDraftRoadStep;

/** The caller owns one candidate cache. Its search revision binds the native search and movement policy. */
export function createDraftRoadCache(prepare: DraftRoadProvider = prepareDraftRoadStep): DraftRoadProvider {
  let saved: { key: string; prepared: ReturnType<DraftRoadProvider> } | undefined;
  return (input,revision) => {
    const key = JSON.stringify([revision,input.entries,input.storage,input.anchors,input.observation,input.limits]);
    if (saved?.key !== key) saved = { key,prepared: prepare(input,revision) };
    return saved.prepared;
  };
}
