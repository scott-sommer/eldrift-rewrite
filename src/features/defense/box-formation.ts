import { placeOffset } from '../../core/geometry/transforms';
import type { TransformIndex } from '../../core/geometry/transforms';
import type { WorldPosition } from '../../core/geometry/world-position';

export type FormationRole = 'A' | 'D' | 'H';
export interface BoxMember { name: string; role?: FormationRole; slot?: number }
export interface BoxPattern { width: number; rotation: TransformIndex; roles?: readonly FormationRole[] }
export interface BoxSlot { index: number; position: WorldPosition; role?: FormationRole }

export function boxSlots(anchor: WorldPosition,pattern: BoxPattern): BoxSlot[] {
  if (!Number.isInteger(pattern.width) || pattern.width < 1 || pattern.width > 12) return [];
  const slots: BoxSlot[] = [];
  for (let index = 0; index < pattern.width*4; index++) {
    const position = placeOffset(anchor,{ x: index % pattern.width,y: Math.floor(index/pattern.width) },pattern.rotation,1);
    if (!position) return [];
    const role = pattern.roles?.[index];
    slots.push({ index,position: { room: anchor.room,...position },...(role ? { role } : {}) });
  }
  return slots;
}

export function assignBoxSlots(members: readonly BoxMember[],slots: readonly BoxSlot[]): Map<string,BoxSlot> {
  const assigned = new Map<string,BoxSlot>(), occupied = new Set<number>();
  const sorted = [...members].sort((a,b) => a.name.localeCompare(b.name));
  const retain = (member: BoxMember,slot: BoxSlot) => {
    assigned.set(member.name,slot);
    occupied.add(slot.index);
  };
  for (const member of sorted) {
    const prior = slots.find(slot => slot.index === member.slot && compatible(member,slot) && !occupied.has(slot.index));
    if (prior) retain(member,prior);
  }
  for (const member of sorted) {
    if (assigned.has(member.name)) continue;
    const free = slots.find(slot => slot.role === member.role && compatible(member,slot) && !occupied.has(slot.index))
      ?? slots.find(slot => compatible(member,slot) && !occupied.has(slot.index));
    if (free) retain(member,free);
  }
  return assigned;
}

function compatible(member: BoxMember,slot: BoxSlot): boolean {
  return !slot.role || member.role === slot.role;
}
