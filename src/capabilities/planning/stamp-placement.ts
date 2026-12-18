import { claimStampTiles } from './stamp-claims';
import { placeOffset } from '../../core/geometry/transforms';
import type { TransformIndex } from '../../core/geometry/transforms';
import { tileIndex } from '../../core/geometry/local-grid';
import type { Tile } from '../../core/geometry/local-grid';
import type { AssessmentInput } from './assessment-model';
import type { StagedTile, TemplateTile } from './template';
import { placementFailures } from './placement-validation';
import { validatePlanningConstraints } from './preservation';
export interface StampTile extends TemplateTile { rcl: number; priority?: number; tag?: string }
export interface LayoutStamp { id: string; tiles: readonly StampTile[]; ports: readonly Tile[] }
export interface StampPlacementInput {
  stamp: LayoutStamp; anchor: Tile; transform: TransformIndex; observation: AssessmentInput;
  entries: readonly StagedTile[]; corridors: readonly Tile[];
  claimed?: readonly string[];
  blocksMovement: (type: string) => boolean;
}
/** Atomic geometry admission only; whole-plan capacity/access/scoring remain separate. */
export function placeStamp(input: StampPlacementInput) {
  const { stamp, anchor, transform } = input;
  if (!stamp.id || !stamp.tiles.length || !stamp.ports.length) throw new Error('Invalid stamp definition');
  const placed = stampTiles(stamp, anchor, transform);
  const ports = stamp.ports.map(offset => placeOffset(anchor, offset, transform, 2));
  if (placed.some(tile => !tile) || ports.some(tile => !tile)) return rejected('bounds');
  const tiles = placed as StagedTile[], roads = ports as Tile[];
  const claimed = claimStampTiles(tiles, input.claimed ?? []);
  if (!claimed) return rejected('claimed-structure');
  const entries = mergeStampEntries(input.entries, tiles);
  if (!entries) return rejected('duplicate-structure');
  return admitStamp(entries, roads, claimed, input);
}
function admitStamp(entries: StagedTile[], roads: Tile[], claimed: string[], input: StampPlacementInput) {
  const failures = placementFailures(entries, input.observation);
  if (failures.length) return rejected(failures[0]!);
  const violations = stampConstraints(entries, input.observation);
  if (violations.length) return rejected(violations[0]!.id + ':' + violations[0]!.reason);
  const walkable = stampWalkability(entries,input);
  if (!roads.every(position => walkable.road(position) && !walkable.blocked(position))) return rejected('blocked-port');
  if (input.corridors.some(walkable.blocked)) return rejected('blocked-corridor');
  return { ok: true as const,entries: entries.map(entry => ({ ...entry,position: { ...entry.position } })),ports: roads,claimed };
}

function mergeStampEntries(existing: readonly StagedTile[],tiles: readonly StagedTile[]) {
  const entries = [...existing];
  const occupied = new Set(existing.map(entry => placementKey(entry)));
  const seen = new Set<string>();
  for (const tile of tiles) {
    const key = placementKey(tile);
    if (seen.has(key)) return undefined;
    seen.add(key);
    if (!occupied.has(key)) entries.push(tile);
  }
  return entries;
}

function placementKey(tile: StagedTile): string {
  return tile.type + ':' + tileIndex(tile.position);
}

function stampWalkability(entries: readonly StagedTile[],input: StampPlacementInput) {
  const roads = new Set<number>(), blocked = new Set<number>();
  for (const entry of entries) {
    const index = tileIndex(entry.position);
    if (entry.type === 'road') roads.add(index);
    if (input.blocksMovement(entry.type)) blocked.add(index);
  }
  for (const entry of input.observation.infrastructure) if (!entry.walkable) blocked.add(tileIndex(entry.position));
  for (const entry of input.observation.objects) blocked.add(tileIndex(entry.position));
  return {
    road: (position: Tile) => roads.has(tileIndex(position)),
    blocked(position: Tile) {
      const index = tileIndex(position);
      return input.observation.terrain[index] === 'wall' || blocked.has(index);
    },
  };
}

function rejected(reason: string) { return { ok: false as const, reason }; }

function stampTiles(stamp: LayoutStamp, anchor: Tile, transform: TransformIndex) {
  return stamp.tiles.map(tile => {
    const position = placeOffset(anchor, tile.offset, transform, 2);
    return position ? { type: tile.type, position, rcl: tile.rcl,
      ...(tile.priority === undefined ? {} : { priority: tile.priority }),
      ...(tile.tag === undefined ? {} : { tag: tile.tag }) } : undefined;
  });
}

function stampConstraints(entries: readonly StagedTile[], observation: AssessmentInput) {
  const touched = new Set(entries.map(entry => tileIndex(entry.position)));
  const constraints = observation.constraints.filter(item => item.kind !== 'locked' || touched.has(tileIndex(item.position)));
  return validatePlanningConstraints(entries, constraints);
}
