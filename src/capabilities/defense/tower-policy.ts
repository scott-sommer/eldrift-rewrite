export type TowerActionKind = 'attack' | 'heal' | 'repair';
interface Tile { x: number; y: number }
export interface TowerUnit extends Tile { id: string; energy: number }
export interface TowerTarget extends Tile { id: string; hits: number; goal: number; priority: number; recovery?: true }
export interface TowerIntent { tower: string; target: string; kind: TowerActionKind }
export interface TowerPolicy {
  energyCost: number;
  reserve: number;
  repairFunded: boolean;
  combatHealLimit?: number;
  amount(kind: TowerActionKind,range: number): number;
}

export function planTowerActions(towers: readonly TowerUnit[],hostiles: readonly TowerTarget[],injured: readonly TowerTarget[],
  maintenance: readonly TowerTarget[],policy: TowerPolicy): TowerIntent[] {
  const intents: TowerIntent[] = [];
  const predicted = new Map<string,number>();
  const recovery = combatRecoveryTargets(hostiles,injured);
  let remainingCombatHeals = policy.combatHealLimit ?? 0;
  for (const tower of [...towers].sort((a,b) => a.id.localeCompare(b.id))) {
    if (tower.energy < policy.energyCost) continue;
    const support = remainingCombatHeals > 0 ? nominate('heal',tower,recovery,predicted,policy) : undefined;
    if (support) remainingCombatHeals--;
    const intent = support ?? chooseTowerIntent(tower,{ hostiles,injured,maintenance },predicted,policy);
    if (intent) intents.push(intent);
  }
  return intents;
}

function combatRecoveryTargets(hostiles: readonly TowerTarget[],injured: readonly TowerTarget[]) {
  return hostiles.length ? injured.filter(unit => unit.recovery) : [];
}

interface TowerTargets { hostiles: readonly TowerTarget[]; injured: readonly TowerTarget[]; maintenance: readonly TowerTarget[] }

function chooseTowerIntent(tower: TowerUnit,targets: TowerTargets,predicted: Map<string,number>,policy: TowerPolicy) {
  return targets.hostiles.length ? nominate('attack',tower,targets.hostiles,predicted,policy)
    : nominate('heal',tower,targets.injured,predicted,policy) ?? maintenanceIntent(tower,targets.maintenance,predicted,policy);
}

function maintenanceIntent(tower: TowerUnit,targets: readonly TowerTarget[],predicted: Map<string,number>,policy: TowerPolicy) {
  if (!policy.repairFunded || tower.energy <= policy.reserve) return undefined;
  return nominate('repair',tower,targets,predicted,policy);
}

function nominate(kind: TowerActionKind,tower: TowerUnit,targets: readonly TowerTarget[],predicted: Map<string,number>,
  policy: TowerPolicy): TowerIntent | undefined {
  const remaining = (item: TowerTarget) => Math.max(0,(kind === 'attack' ? item.hits : item.goal-item.hits)-(predicted.get(item.id) ?? 0));
  const rank = (a: TowerTarget,b: TowerTarget) => a.priority-b.priority || distance(tower,a)-distance(tower,b)
    || remaining(a)-remaining(b) || a.id.localeCompare(b.id);
  // Damage is deliberately concentrated: boosted TOUGH and healing can defeat nominal lethality.
  const candidates = kind === 'attack' ? targets : targets.filter(item => remaining(item) > 0);
  const target = [...candidates].sort(rank)[0];
  if (!target) return undefined;
  predicted.set(target.id,(predicted.get(target.id) ?? 0)+policy.amount(kind,distance(tower,target)));
  return { tower: tower.id,target: target.id,kind };
}

function distance(a: Tile,b: Tile) { return Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)); }
