import { validWorldPosition } from '../../core/geometry/world-position';
import type { WorldPosition } from '../../core/geometry/world-position';
import type { MissionPlan,MissionStage } from './plan';
import { missionStageLimit,missionTargetLimit,validMissionId,validMissionPlan } from './plan';
import { parseMissionStage } from './marker-stage';

export interface MissionMarker { name: string; position: WorldPosition }
type InvalidReason = 'id' | 'marker' | 'duplicate-stage' | 'missing-stage' | 'targets' | 'limit';
export type CompileMissionResult =
  | { status: 'ready'; plan: MissionPlan }
  | { status: 'no-markers' }
  | { status: 'invalid'; reason: InvalidReason; marker?: string; stage?: number };
type Draft = { primary?: MissionStage; targets: WorldPosition[] };

export function compileMissionMarkers(id: string,markers: readonly MissionMarker[]): CompileMissionResult {
  if (!validMissionId(id)) return { status: 'invalid',reason: 'id' };
  const selected = markers.filter(marker => marker.name.startsWith('Miss:' + id + ':')).sort((a,b) => a.name.localeCompare(b.name));
  if (!selected.length) return { status: 'no-markers' };
  if (selected.length > missionStageLimit*(missionTargetLimit+1)) return { status: 'invalid',reason: 'limit' };
  const drafts = new Map<number,Draft>();
  for (const marker of selected) {
    const error = addMarker(drafts,marker);
    if (error) return { status: 'invalid',reason: error,marker: marker.name };
  }
  return finalize(id,drafts);
}

function addMarker(drafts: Map<number,Draft>,marker: MissionMarker): InvalidReason | undefined {
  const [,,stage,kind,...args] = marker.name.split(':');
  const index = Number(stage);
  if (!validIndex(index,stage) || !validWorldPosition(marker.position)) return 'marker';
  const draft = drafts.get(index) ?? { targets: [] };
  drafts.set(index,draft);
  if (kind && /^(?:Tar|tar)[0-9]*$/.test(kind)) return addTarget(draft,args,marker.position);
  if (draft.primary) return 'duplicate-stage';
  const primary = parseMissionStage(kind,args,marker.position);
  if (!primary) return 'marker';
  draft.primary = primary;
  return undefined;
}

function validIndex(index: number,token: string | undefined): boolean {
  return String(index) === token && Number.isInteger(index) && index >= 0 && index < missionStageLimit;
}

function addTarget(draft: Draft,args: string[],position: WorldPosition): InvalidReason | undefined {
  if (args.length > 1 || args.length === 1 && !validMissionId(args[0])) return 'marker';
  if (draft.targets.some(item => item.room === position.room && item.x === position.x && item.y === position.y)) return undefined;
  if (draft.targets.length >= missionTargetLimit) return 'limit';
  draft.targets.push(position);
  return undefined;
}

function finalize(id: string,drafts: ReadonlyMap<number,Draft>): CompileMissionResult {
  const stages: MissionStage[] = [];
  for (let stage = 0; stage < drafts.size; stage++) {
    const draft = drafts.get(stage), primary = draft?.primary;
    if (!draft || !primary) return { status: 'invalid',reason: 'missing-stage',stage };
    const complete = attachTargets(primary,draft.targets);
    if (!complete) return { status: 'invalid',reason: 'targets',stage };
    stages.push(complete);
  }
  const plan = { id,stages };
  return validMissionPlan(plan) ? { status: 'ready',plan } : { status: 'invalid',reason: 'marker' };
}

function attachTargets(stage: MissionStage,targets: WorldPosition[]): MissionStage | undefined {
  if (!targets.length) return stage;
  if (stage.kind !== 'Form' && stage.kind !== 'Train') return undefined;
  return targets.every(target => target.room === stage.position.room) ? { ...stage,targets } : undefined;
}
