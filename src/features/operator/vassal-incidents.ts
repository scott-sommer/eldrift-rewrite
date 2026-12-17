import type { Vassal } from './vassals';

export function vassalSuspended(entry: Vassal,tick: number): boolean {
  return entry.occupied === true || tick < (entry.invadedUntil ?? 0);
}

/** A new attack after the initial suspension and before the watch expires requires manual clearance. */
export function recordVassalAttack(entry: Vassal,tick: number): Vassal {
  if (vassalSuspended(entry,tick)) return entry;
  if (tick < (entry.watchUntil ?? 0)) return { ...entry,occupied: true };
  return { ...entry,invadedUntil: tick+2000,watchUntil: tick+3000 };
}
