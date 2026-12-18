import { repeatedBody } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import type { SpawnBoost } from '../../capabilities/spawning/boost';
import { legacyBoostPreferences } from '../industry/boosts/legacy-preferences';
import type { MissionRole } from './formations';

export interface MissionBoostPolicy { tier: 1 | 2 | 3; required: boolean; timeout: number }

export function validMissionBoost(policy: MissionBoostPolicy): boolean {
  return !!policy && [1,2,3].includes(policy.tier) && typeof policy.required === 'boolean'
    && Number.isSafeInteger(policy.timeout) && policy.timeout >= 1 && policy.timeout <= 1500;
}

export function missionArmoredEquipment(role: MissionRole,base: readonly BodyPart[],pattern: readonly BodyPart[],budget: number,policy?: MissionBoostPolicy) {
  if (!policy || role === 'S' || role === 'C' || !base.length) return { body: [...base] };
  const armored = repeatedBody(['tough',...pattern],budget);
  const body = armored.length ? armorFirst(armored) : [...base];
  return { body,boost: missionSpawnBoost(body,policy) };
}

function armorFirst(parts: readonly BodyPart[]): BodyPart[] {
  return [...parts.filter(part => part === 'tough'),...parts.filter(part => part !== 'tough')];
}

function missionSpawnBoost(body: readonly BodyPart[],policy: MissionBoostPolicy): SpawnBoost {
  const steps = [...new Set(body)].flatMap(part => {
    const resource = legacyBoostPreferences[part]?.compounds[3-policy.tier];
    return resource ? [{ part,resource,count: body.filter(candidate => candidate === part).length }] : [];
  });
  return { steps,required: policy.required,timeout: policy.timeout };
}
