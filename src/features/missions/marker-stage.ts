import type { WorldPosition } from '../../core/geometry/world-position';
import type { MissionStage } from './plan';
import { missionStageLimit,validCardinal,validMissionId } from './plan';
import { room } from '../remotes/assignment-validation';

export function parseMissionStage(kind: string | undefined,args: string[],position: WorldPosition): MissionStage | undefined {
  switch (kind) {
    case 'Rally': case 'Portal': case 'Claim': case 'Sign': return !args.length ? { kind,position } : undefined;
    case 'Train': return parseTrain(args,position);
    case 'Form': return parseForm(args,position);
    case 'Hunt': return parseHunt(args,position);
    default: return undefined;
  }
}

function parseTrain(args: string[],position: WorldPosition): MissionStage | undefined {
  const formation = args[0];
  return args.length === 1 && validMissionId(formation) ? { kind: 'Train',position,formation,targets: [] } : undefined;
}

function parseForm([formation,bearing,modifier,...extra]: string[],position: WorldPosition): MissionStage | undefined {
  const direction = Number(bearing);
  if (!validMissionId(formation) || !validCardinal(direction) || String(direction) !== bearing || extra.length) return undefined;
  if (modifier !== undefined && modifier !== 'fpos') return undefined;
  return { kind: 'Form',position,formation,direction,lockPosition: modifier === 'fpos',targets: [] };
}

function parseHunt([roomList,structures,...extra]: string[],position: WorldPosition): MissionStage | undefined {
  const rooms = roomList?.split(',');
  if (!rooms || rooms.length > missionStageLimit || extra.length || !rooms.every(room)) return undefined;
  if (structures !== undefined && !validMissionId(structures)) return undefined;
  return { kind: 'Hunt',position,rooms: [...new Set(rooms)],...(structures === undefined ? {} : { structures }) };
}
