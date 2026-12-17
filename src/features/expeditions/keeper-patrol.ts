import type { IntelObject, RoomSummary } from '../intel/model';

export const keeperOwner = 'Source Keeper';
export interface KeeperLairFact extends IntelObject { respawnsAt?: number | null }
export interface KeeperPatrolFacts {
  tick: number;
  visible: boolean;
  foreignThreat: boolean;
  lairs: readonly KeeperLairFact[];
  keepers: readonly IntelObject[];
}
export interface KeeperPatrolView {
  position: { x: number; y: number };
  present: boolean;
  paired: boolean;
  combatReady: boolean;
  expiresAt: number;
  respawnMargin: number;
}
export type KeeperPatrolDecision =
  | { phase: 'travel' | 'rally' | 'recall' | 'standby' }
  | { phase: 'engage' | 'patrol'; target: IntelObject };

export function observeKeeperFacts(summary: RoomSummary | undefined,tick: number,allies: ReadonlySet<string>): KeeperPatrolFacts {
  if (summary?.observedAt !== tick) return { tick,visible: false,foreignThreat: false,lairs: [],keepers: [] };
  const hostiles = summary.units.filter(unit => !unit.owned && !allies.has(unit.owner));
  const lairs = summary.structures.filter(item => item.type === 'keeperLair').map(({ id,x,y,keeperLair }) =>
    ({ id,x,y,...(keeperLair ? { respawnsAt: keeperLair.respawnsAt } : {}) }));
  const foreignThreat = hostiles.some(unit => unit.owner !== keeperOwner)
    || summary.structures.some(item => item.hostile && !item.owned && ['tower','invaderCore'].includes(item.type));
  return { tick,visible: true,foreignThreat,lairs,keepers: summary.units.filter(unit => !unit.owned && unit.owner === keeperOwner && !unit.power) };
}

export function decideKeeperPatrol(facts: KeeperPatrolFacts,view: KeeperPatrolView): KeeperPatrolDecision {
  if (facts.tick >= view.expiresAt || facts.foreignThreat || !view.combatReady) return { phase: 'recall' };
  if (!view.present) return { phase: 'travel' };
  if (!view.paired || !facts.visible) return { phase: 'rally' };
  const nearby = [...facts.keepers].sort((a,b) => range(a,view.position)-range(b,view.position) || a.id.localeCompare(b.id))[0];
  if (nearby) return { phase: 'engage',target: nearby };
  const next = facts.lairs.filter(lair => typeof lair.respawnsAt === 'number' && lair.respawnsAt <= facts.tick+view.respawnMargin)
    .sort((a,b) => a.respawnsAt!-b.respawnsAt! || a.id.localeCompare(b.id))[0];
  return next ? { phase: 'patrol',target: next } : { phase: 'standby' };
}

function range(a: { x: number; y: number },b: { x: number; y: number }) {
  return Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
}

/** A harvest window needs a current countdown, a clear room and enough time to leave. */
export function keeperHarvestUntil(facts: KeeperPatrolFacts,exitTicks: number): number | undefined {
  if (!facts.visible || facts.foreignThreat || facts.keepers.length || !facts.lairs.length
    || !facts.lairs.every(lair => typeof lair.respawnsAt === 'number')) return undefined;
  const deadline = Math.min(...facts.lairs.map(lair => lair.respawnsAt!))-exitTicks;
  return deadline > facts.tick ? deadline : undefined;
}
