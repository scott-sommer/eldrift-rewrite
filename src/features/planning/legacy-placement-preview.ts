import { roomCoordinates } from '../../core/geometry/room-grid';
import { placementKey } from './dependencies';
import { validEntry } from './plan-model';
import type { PlanEntry } from './plan-model';

interface PlacementPreview {
  candidates: { path: string; room: string; entry: PlanEntry }[];
  regenerate: string[];
  review: { path: string; reason: string }[];
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validRoom(room: string): boolean {
  try { roomCoordinates(room); return true; } catch { return false; }
}

/** Convert explicit intent into placement candidates. The normal planner still owns contextual validation. */
export function previewLegacyPlacements(build: unknown, types: ReadonlySet<string>): PlacementPreview {
  const result: PlacementPreview = { candidates: [],regenerate: [],review: [] };
  if (build === undefined) return result;
  if (!record(build)) { result.review.push({ path: 'build',reason: 'invalid-build-map' }); return result; }
  for (const [room, groups] of Object.entries(build)) {
    const path = 'build.' + room;
    if (!validRoom(room) || !record(groups)) { result.review.push({ path,reason: 'invalid-room-build-map' }); continue; }
    previewRoom(result,room,groups,types);
  }
  return result;
}

function previewRoom(result: PlacementPreview, room: string, groups: Record<string, unknown>, types: ReadonlySet<string>): void {
  const seen = new Map<string,string>(), duplicates = new Set<string>();
  const roomCandidates: PlacementPreview['candidates'] = [];
  for (const [type, entries] of Object.entries(groups)) {
    const path = 'build.' + room + '.' + type;
    if (!Array.isArray(entries)) { result.review.push({ path,reason: 'invalid-placement-list' }); continue; }
    entries.forEach((input,index) => {
      const entryPath = path + '[' + index + ']';
      if (record(input) && input.source === 'roomPlan') { result.regenerate.push(entryPath); return; }
      const entry = operatorPlacement(input,room,type,types);
      if (!entry) { result.review.push({ path: entryPath,reason: 'unsupported-or-invalid-placement' }); return; }
      const key = placementKey(entry), earlier = seen.get(key);
      if (earlier) {
        if (!duplicates.has(earlier)) result.review.push({ path: earlier,reason: 'duplicate-placement' });
        duplicates.add(earlier);
        result.review.push({ path: entryPath,reason: 'duplicate-placement' });
        return;
      }
      seen.set(key,entryPath);
      roomCandidates.push({ path: entryPath,room,entry });
    });
  }
  result.candidates.push(...roomCandidates.filter(candidate => !duplicates.has(candidate.path)));
}

function operatorPlacement(input: unknown, room: string, type: string, types: ReadonlySet<string>): PlanEntry | undefined {
  if (!record(input) || (input.source !== 'flag' && input.source !== 'manual') || !record(input.pos)) return undefined;
  if (input.t !== type || input.pos.roomName !== room) return undefined;
  const entry = { type,x: input.pos.x,y: input.pos.y,rcl: input.level,priority: input.priority ?? 0,source: 'operator',
    ...(input.tag === undefined ? {} : { tag: input.tag }) };
  return validEntry(entry,types) ? entry : undefined;
}
