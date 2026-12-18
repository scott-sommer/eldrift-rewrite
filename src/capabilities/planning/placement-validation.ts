import { tileIndex } from '../../core/geometry/local-grid';
import { terrainPlacementFailure } from './terrain-placement';
import type { AssessmentInput } from './assessment-model';
import type { PlacedTile } from './template';
/** Final occupancy policy from pinned engine sharing rules; duplicate entries are rejected elsewhere. */
export function canShareTile(first: string, second: string): boolean {
  return first !== second && (shared(first) || shared(second));
}
function shared(type: string): boolean { return type === 'road' || type === 'rampart'; }

/** Retains observed infrastructure; demolition/migration must be explicitly modeled before removal. */
export function placementFailures(entries: readonly PlacedTile[], input: AssessmentInput): string[] {
  return createPlacementValidator(input)(entries);
}

export function createPlacementValidator(input: AssessmentInput) {
  const observed = new Map<number,string[]>();
  for (const existing of input.infrastructure) {
    const index = tileIndex(existing.position);
    const types = observed.get(index);
    if (types) types.push(existing.type);
    else observed.set(index,[existing.type]);
  }
  return (entries: readonly PlacedTile[]) => conflicts(entries,input,observed);
}

function conflicts(entries: readonly PlacedTile[],input: AssessmentInput,observed: ReadonlyMap<number,string[]>) {
  const failures: string[] = [];
  const planned = new Map<number,string[]>();
  for (const entry of entries) {
    const key = entry.type + ':' + entry.position.x + ':' + entry.position.y;
    const terrain = terrainPlacementFailure(entry, input);
    if (terrain) failures.push(key + ':' + terrain);
    const index = tileIndex(entry.position);
    const neighbours = planned.get(index) ?? [];
    if (neighbours.some(type => !canShareTile(type, entry.type))) failures.push(key + ':planned-conflict');
    neighbours.push(entry.type);
    planned.set(index, neighbours);
    if (observed.get(index)?.some(type => type !== entry.type && !canShareTile(type,entry.type))) {
      failures.push(key + ':existing-conflict');
    }
  }
  return failures.sort();
}
