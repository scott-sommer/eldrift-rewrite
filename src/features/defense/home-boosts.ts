import type { HomeDefenseConfig } from '../../config/home-defense';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import type { SpawnBoost } from '../../capabilities/spawning/boost';
import { homeDefenderBody } from './home-response';
import type { HomeDefenderRole } from './home-response';

const compounds = {
  attack: ['UH','UH2O','XUH2O'],
  ranged_attack: ['KO','KHO2','XKHO2'],
  move: ['ZO','ZHO2','XZHO2'],
  tough: ['GO','GHO2','XGHO2'],
} as const;

export function homeDefenderEquipment(role: HomeDefenderRole,budget: number,pressure: number,settings: Readonly<HomeDefenseConfig>) {
  const { homeDefenseBoostTier: tier,homeDefenseBoostTimeout: timeout } = settings;
  if (!tier || pressure < 10) return { body: homeDefenderBody(role,budget) };
  const weapon = role === 'melee' ? 'attack' : 'ranged_attack';
  const armored = repeatedBody(['tough',weapon,'move','move'],budget);
  const body = armored.length ? armorFirst(armored) : homeDefenderBody(role,budget);
  const boost = boostContract(body,weapon,tier,timeout);
  return boost ? { body,boost } : { body };
}

function armorFirst(parts: readonly BodyPart[]) {
  return [...parts.filter(part => part === 'tough'),...parts.filter(part => part !== 'tough')];
}

function boostContract(body: readonly BodyPart[],weapon: 'attack' | 'ranged_attack',tier: 1 | 2 | 3,timeout: number): SpawnBoost | undefined {
  if (!body.length) return;
  const parts = [weapon,'move','tough'] as const;
  const steps = parts.flatMap(part => {
    const count = body.filter(item => item === part).length;
    return count ? [{ part,count,resource: compounds[part][tier-1]! }] : [];
  });
  return { required: false,timeout,steps };
}
