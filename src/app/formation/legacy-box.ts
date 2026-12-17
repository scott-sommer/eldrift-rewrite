import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { assignBoxSlots,boxSlots } from '../../features/defense/box-formation';
import type { BoxPattern,FormationRole } from '../../features/defense/box-formation';
import type { Position } from '../../capabilities/movement/step';
import type { EmpireFeature } from '../runtime-model';
import type { createNativeDispatch } from '../native-dispatch';
import { moveBoxMembers } from './box-movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;

declare global {
  interface FlagMemory { boxLength?: number; direction?: number; roleMap?: string | FormationRole[]; disabled?: boolean }
  interface CreepMemory { squad?: string; position?: number; role?: string }
}

export function createLegacyBoxFormation(getDispatch: () => Dispatch): EmpireFeature {
  return { id: 'legacy-box-formation',scope: 'empire',urgency: 'urgent',interval: 1,run() {
    const flag = Game.flags.formation;
    if (!flag || flag.memory.disabled) return;
    const pattern = patternFromFlag(flag.memory);
    if (!pattern) return;
    const slots = boxSlots(movementPosition(flag.pos),pattern);
    if (!slots.length) return;
    const members = Object.values(Game.creeps).filter(isBoxMember);
    const assignments = assignBoxSlots(members.map(describeMember),slots);
    const moves = members.flatMap(unit => {
      const slot = assignments.get(unit.name);
      if (!slot) return [];
      if (unit.memory.position !== slot.index) unit.memory.position = slot.index;
      return [{ unit,destination: slot.position as Position }];
    });
    if (moves.length) moveBoxMembers(getDispatch(),moves);
  } };
}

function patternFromFlag(memory: FlagMemory): BoxPattern | undefined {
  const width = memory.boxLength, direction = memory.direction ?? 1;
  const rotation = rotationFor(direction);
  if (width === undefined || rotation === undefined) return undefined;
  const roles = memory.roleMap === undefined ? undefined : Array.from(memory.roleMap).map(roleFromCode);
  if (roles?.some(role => !role)) return undefined;
  return { width,rotation,...(roles ? { roles: roles as FormationRole[] } : {}) };
}

function rotationFor(direction: number): BoxPattern['rotation'] | undefined {
  switch (direction) {
    case 1: return 0;
    case 3: return 1;
    case 5: return 2;
    case 7: return 3;
    default: return undefined;
  }
}

function isBoxMember(unit: Creep): boolean {
  return unit.my && !unit.spawning && unit.memory.squad === 'formation' && !unit.memory.population;
}

function describeMember(unit: Creep) {
  const role = legacyRole(unit.memory.role), slot = unit.memory.position;
  return { name: unit.name,...(role ? { role } : {}),...(slot !== undefined ? { slot } : {}) };
}

function roleFromCode(code: string): FormationRole | undefined {
  switch (code) {
    case 'A': case 'D': case 'H': return code;
    default: return undefined;
  }
}

function legacyRole(role?: string): FormationRole | undefined {
  switch (role) {
    case 'attacker': return 'A';
    case 'demolisher': return 'D';
    case 'healer': return 'H';
    default: return undefined;
  }
}
