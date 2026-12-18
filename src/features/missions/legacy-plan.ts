import { validWorldPosition } from '../../core/geometry/world-position';
import { missionFormation } from './formations';
import { parseMissionStage } from './marker-stage';
import { missionStageLimit,missionTargetLimit,validMissionId,validMissionPlan } from './plan';
import type { MissionStage } from './plan';

type RecordData = Record<string,unknown>;
const kinds = ['Rally','Form','Train','Claim','Portal','Hunt'] as const;

function record(value: unknown): RecordData | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : undefined;
}

function position(value: unknown) {
  const source = record(value);
  const point = { room: source?.roomName,x: source?.x,y: source?.y };
  return validWorldPosition(point) ? point : undefined;
}

export function convertLegacyMissionPlan(id: string,value: unknown) {
  const source = record(value);
  if (!validMissionId(id) || !source || ![0,1,2].some(type => type === source.type)
    || !Array.isArray(source.stages) || source.stages.length > missionStageLimit) {
    return { status: 'review',reason: 'plan-shape' } as const;
  }
  const stages: MissionStage[] = [];
  for (const [index,legacy] of source.stages.entries()) {
    const stage = convertStage(legacy,source.formations);
    if (!stage) return { status: 'review',reason: 'stage-options-or-criteria',index } as const;
    stages.push(stage);
  }
  const plan = { id,stages };
  return validMissionPlan(plan) ? { status: 'ready',plan } as const : { status: 'review',reason: 'plan-limits' } as const;
}

function convertStage(value: unknown,formations: unknown): MissionStage | undefined {
  const source = record(value), options = record(source?.options), point = position(options?.pos);
  if (!options || !point || typeof source?.type !== 'number') return undefined;
  const kind = kinds[source.type];
  const criteria = record(source.passCriteria);
  if (kind === 'Form' || kind === 'Train') return formationStage(kind,options,formations,criteria,point);
  if (kind === 'Hunt') return huntStage(options,criteria,point);
  return kind && standardCriteria(kind,options,criteria) ? { kind,position: point } : undefined;
}

type Point = NonNullable<ReturnType<typeof position>>;

function samePosition(a: unknown,b: unknown): boolean {
  const left = position(a), right = position(b);
  return !!left && !!right && left.x === right.x && left.y === right.y && left.room === right.room;
}

function standardCriteria(kind: 'Rally' | 'Portal' | 'Claim',options: RecordData,criteria?: RecordData): boolean {
  const pass = record(criteria?.options);
  if (!pass || !samePosition(pass.pos,options.pos)) return false;
  if (kind === 'Claim') return criteria?.type === 6;
  return criteria?.type === 0 && options.range === 2 && pass.range === 4;
}

function huntStage(options: RecordData,criteria: RecordData | undefined,point: Point) {
  const pass = record(criteria?.options);
  if (criteria?.type !== 7 || !samePosition(pass?.pos,options.pos) || options.range !== 2) return undefined;
  if (!Array.isArray(options.rooms) || !options.rooms.every(room => typeof room === 'string' && !room.includes(','))
    || JSON.stringify(options.rooms) !== JSON.stringify(pass?.range)) return undefined;
  const args = [options.rooms.join(',')];
  if (options.structures !== undefined) {
    if (typeof options.structures !== 'string') return undefined;
    args.push(options.structures);
  }
  return parseMissionStage('Hunt',args,point);
}

function formationStage(kind: 'Form' | 'Train',options: RecordData,formations: unknown,criteria: RecordData | undefined,point: Point) {
  const args = formationArgs(kind,options,formations);
  if (!args) return undefined;
  const stage = parseMissionStage(kind,args,point);
  if (stage?.kind !== 'Form' && stage?.kind !== 'Train') return undefined;
  const targets = formationTargets(kind,options,criteria,point.room);
  return targets ? { ...stage,targets } : undefined;
}

function formationArgs(kind: 'Form' | 'Train',options: RecordData,formations: unknown) {
  const index = options.formationIndex ?? 0;
  if (!Array.isArray(formations) || typeof index !== 'number' || !Number.isSafeInteger(index)) return undefined;
  const preset = record(formations[index]);
  if (!validMissionId(preset?.id) || !missionFormation(preset.id)) return undefined;
  return kind === 'Train' ? [preset.id] : formArgs(preset.id,preset.direction,options.fpos);
}

function formArgs(id: string,direction: unknown,lock: unknown) {
  if (typeof direction !== 'number' || !validPositionLock(lock)) return undefined;
  return [id,String(direction),...(lock ? ['fpos'] : [])];
}

function validPositionLock(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function formationTargets(kind: 'Form' | 'Train',options: RecordData,criteria: RecordData | undefined,room: string) {
  const pass = record(criteria?.options);
  const targetIds = options.targetIds;
  if (targetIds === undefined) {
    return criteria?.type === (kind === 'Form' ? 2 : 3) && samePosition(pass?.pos,options.pos) ? [] : undefined;
  }
  if (criteria?.type !== 4 || pass?.roomName !== room) return undefined;
  return destroyTargets(targetIds,pass.targetIds,room);
}

function destroyTargets(targetIds: unknown,criteriaTargets: unknown,room: string) {
  if (!Array.isArray(targetIds) || !targetIds.length
    || targetIds.length > missionTargetLimit || !Array.isArray(criteriaTargets) || criteriaTargets.length !== targetIds.length) return undefined;
  const targets: Point[] = [];
  for (const [index,target] of targetIds.entries()) {
    const point = position(target);
    if (!point || point.room !== room || !samePosition(target,criteriaTargets[index])) return undefined;
    targets.push(point);
  }
  return targets;
}
