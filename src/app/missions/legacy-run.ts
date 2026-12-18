import { validWorldPosition } from '../../core/geometry/world-position';
import { convertLegacyMissionPlan } from '../../features/missions/legacy-plan';
import { validMissionId } from '../../features/missions/plan';
import type { MissionStage } from '../../features/missions/plan';
import { createMissionRunStore } from '../../features/missions/run-store';
import type { StatePort } from '../../persistence/versioned-state';
import { bindLegacyRoster } from './legacy-roster';
import { prepareMissionRun } from './launch';
import type { MissionSpawnOptions } from './launch';

type RunOptions = Omit<MissionSpawnOptions,'rooms'>;
type RecordData = Record<string,unknown>;

export function createLegacyRunImport(state: StatePort) {
  const runs = createMissionRunStore(state);
  return {
    previewLegacyRun,
    importLegacyRun(id: string,value: unknown,snapshotPlan: unknown,options: RunOptions) {
      if (runs.read().some(run => run.id === id)) return { status: 'duplicate-id' } as const;
      const preview = previewLegacyRun(id,value,snapshotPlan,options);
      return preview.status === 'ready' ? { status: runs.start(preview.run) } : preview;
    },
  };
}

function previewLegacyRun(id: string,value: unknown,snapshotPlan: unknown,options: RunOptions) {
  const source = record(value);
  if (!source || !validHeader(source,id)) return { status: 'review-run-state' } as const;
  const plan = convertLegacyMissionPlan(source.missionPlanId as string,snapshotPlan);
  if (plan.status !== 'ready') return { status: 'review-plan',detail: plan } as const;
  const index = source.stageIndex as number;
  const stage = plan.plan.stages[index];
  if (!stage || !transferableStage(stage,source)) return { status: 'review-stage-cursor',index } as const;
  const names = strings(source.creepIds), rooms = strings(source.spawnRooms);
  if (!names || !rooms) return { status: 'review-roster' } as const;
  const launch = prepareMissionRun(plan.plan,id,{ ...options,rooms });
  if (launch.status !== 'ready') return launch;
  const roster = bindLegacyRoster(launch.run,names);
  if (!roster) return { status: 'review-roster' } as const;
  return { status: 'ready',run: { ...launch.run,roster,legacyPending: true,progress: { ...launch.run.progress,phase: String(index) } } } as const;
}

function validHeader(source: RecordData,id: string): boolean {
  return validMissionId(id) && source.id === id && source.type === 1 && source.state === 1
    && validMissionId(source.missionPlanId) && Number.isSafeInteger(source.stageIndex)
    && ['startCriteria','passCriteria','failCriteria'].every(key => source[key] === undefined);
}

function transferableStage(stage: MissionStage,source: RecordData): boolean {
  if (source.headPos !== undefined) return false;
  if (stage.kind === 'Rally' || stage.kind === 'Portal') return source.formationPosition === undefined;
  if (stage.kind !== 'Form' || stage.targets.length) return false;
  return source.formationPosition === undefined || stage.lockPosition && sameAnchor(stage,source.formationPosition);
}

function sameAnchor(stage: MissionStage,value: unknown): boolean {
  const old = record(value);
  const point = { room: old?.roomName,x: old?.x,y: old?.y };
  return validWorldPosition(point) && point.room === stage.position.room && point.x === stage.position.x && point.y === stage.position.y;
}

function strings(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 16) return undefined;
  return value.every(item => typeof item === 'string' && item.length > 0) && new Set(value).size === value.length ? value : undefined;
}

function record(value: unknown): RecordData | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : undefined;
}
