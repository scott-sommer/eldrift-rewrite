import { repeatedBody } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';

export type RemoteResponseKind = 'invader' | 'core' | 'player' | 'keeper';
export interface InvaderParts { attack: number; ranged: number; heal: number; work: number; claim: number }

export function invaderPressure(units: readonly InvaderParts[]) {
  return units.reduce((sum,unit) => sum+2+unit.attack+unit.ranged*1.5+unit.heal*2+unit.work*0.5+unit.claim*3,0);
}

export function responseDemand(kind: RemoteResponseKind,pressure: number,healing: boolean,limit: number,budget: number) {
  if (kind === 'core') return { desired: Math.min(1,limit),body: repeatedBody(['attack','move'],budget,10) };
  if (kind !== 'invader') return { desired: 0,body: [] };
  const desired = Math.min(limit,1+Number(pressure >= 10)+Number(pressure >= 20 || healing));
  const scale = 1+[8,15,24,32].filter(threshold => pressure >= threshold).length;
  const parts: BodyPart[] = healing && budget >= 500 ? ['heal','move'] : [];
  const ranged = repeatedBody(['ranged_attack','move'],budget-parts.length*150,2*Math.max(scale,healing ? 4 : 1));
  return { desired,body: ranged.length ? [...ranged,...parts] : [] };
}
