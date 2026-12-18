import type { Tile } from '../../core/geometry/local-grid';
import { createImmutableJsonCache } from '../../core/immutable-json-cache';
import type { StampPlacementInput } from './stamp-placement';
export type StampReplayDraft = Pick<StampPlacementInput, 'entries' | 'corridors' | 'claimed'>;
export interface StampReplayCache {
  stringify?: (value: unknown) => string | undefined;
  validateAnchors?(lists: readonly (readonly Tile[])[],validate: () => void): void;
  read(signature: string, choices: readonly number[]): StampReplayDraft | undefined;
  readPrefix?(signature: string, choices: readonly number[]): { depth: number; draft: StampReplayDraft } | undefined;
  write(signature: string, choices: readonly number[], draft: StampReplayDraft): void;
}
interface CachedBranch { signature: string; choices: number[]; draft: StampReplayDraft }
/** Retain only the current ancestry, at most one draft per supported stamp depth. */
export function createStampReplayCache(): StampReplayCache {
  let branches: CachedBranch[] = [];
  const validated = new WeakSet<object>();
  return {
    stringify: createImmutableJsonCache(),
    validateAnchors(lists,validate) {
      if (validated.has(lists)) return;
      validate();
      if (frozenAnchors(lists)) validated.add(lists);
    },
    read(signature, choices) {
      const exact = branches.find(branch => branch.choices.length === choices.length && matchesPrefix(branch,signature,choices));
      return exact && copyDraft(exact.draft);
    },
    readPrefix(signature, choices) {
      for (let index = branches.length-1; index >= 0; index--) {
        const prefix = branches[index];
        if (matchesPrefix(prefix,signature,choices)) return { depth: prefix.choices.length,draft: copyDraft(prefix.draft) };
      }
      return undefined;
    },
    write(signature, choices, draft) {
      branches = branches.filter(branch => branch.choices.length < choices.length && matchesPrefix(branch,signature,choices)).slice(-64);
      branches.push({ signature,choices: [...choices],draft: copyDraft(draft) });
    },
  };
}

function frozenAnchors(lists: readonly (readonly object[])[]): boolean {
  return Object.isFrozen(lists) && lists.every(list => Object.isFrozen(list) && list.every(tile => Object.isFrozen(tile)));
}

function copyDraft(draft: StampReplayDraft): StampReplayDraft {
  return JSON.parse(JSON.stringify(draft)) as StampReplayDraft;
}

function matchesPrefix(saved: CachedBranch | undefined, signature: string, choices: readonly number[]): saved is CachedBranch {
  return !!saved && saved.signature === signature && saved.choices.length <= choices.length
    && saved.choices.every((value, index) => value === choices[index]);
}
