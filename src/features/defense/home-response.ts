import { repeatedBody } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';

export type HomeDefenderRole = 'melee' | 'ranged';

const threatRosters = [
  { pressure: 40,melee: 3,ranged: 6 },
  { pressure: 30,melee: 3,ranged: 4 },
  { pressure: 20,melee: 2,ranged: 3 },
  { pressure: 15,melee: 1,ranged: 2 },
  { pressure: 10,melee: 1,ranged: 1 },
  { pressure: 1,melee: 1,ranged: 0 },
];

export function homeDefenderDemand(pressure: number,standing: number,limit: number,budget: number) {
  const roster = threatRosters.find(level => pressure >= level.pressure);
  const total = Math.min(limit,Math.max(standing,(roster?.melee ?? 0)+(roster?.ranged ?? 0)));
  const ranged = Math.min(roster?.ranged ?? 0,Math.max(0,total-1),budget >= 200 ? limit : 0);
  return { melee: total-ranged,ranged };
}

export function homeDefenderBody(role: HomeDefenderRole,budget: number): BodyPart[] {
  return repeatedBody([role === 'melee' ? 'attack' : 'ranged_attack','move'],budget);
}
