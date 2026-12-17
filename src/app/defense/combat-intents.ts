import type { createNativeDispatch } from '../native-dispatch';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function combatAttack(dispatch: Dispatch,creep: Creep,owner: string,target: Creep | Structure,ranged: boolean) {
  return dispatch.arbiter.issue(creep.name,owner,[ranged ? 'ranged' : 'combat'],
    () => ranged ? creep.rangedAttack(target) : creep.attack(target),code => code === OK);
}

export function closestCombatTarget<T extends Creep | Structure>(creep: Creep,targets: readonly T[]): T | undefined {
  return [...targets].sort((a,b) => creep.pos.getRangeTo(a)-creep.pos.getRangeTo(b) || a.id.localeCompare(b.id))[0];
}
