import { createCreepActions } from '../../adapters/screeps/creep-actions';
import { observeCostMatrix } from '../../adapters/screeps/cost-matrix';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { adjacentTiles,insideRoom } from '../../core/geometry/local-grid';
import { closestCombatTarget,combatAttack } from '../defense/combat-intents';
import type { createNativeDispatch } from '../native-dispatch';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
export type MissionContact = Creep | Structure;

export function fightMissionContact(dispatch: Dispatch,unit: Creep,owner: string,targets: readonly MissionContact[]) {
  const target = closestCombatTarget(unit,targets);
  if (!target) return;
  const attack = weapon(unit,target);
  if (!attack) return;
  const range = unit.pos.getRangeTo(target);
  if (range <= attack.range) attack.act(dispatch,unit,owner,target);
  if (attack.range === 3 && kite(dispatch,unit,owner,targets)) return;
  if (range > attack.range) dispatch.movement.move(unit,{ owner,destination: movementPosition(target.pos),range: attack.range,policy: missionMovement });
}

export function attackMissionContact(dispatch: Dispatch,unit: Creep,owner: string,targets: readonly MissionContact[]) {
  const target = closestCombatTarget(unit,targets);
  if (!target) return;
  const attack = weapon(unit,target);
  if (attack && unit.pos.inRangeTo(target,attack.range)) attack.act(dispatch,unit,owner,target);
}

type Weapon = { range: number; act: (dispatch: Dispatch,unit: Creep,owner: string,target: MissionContact) => unknown };
const ranged: Weapon = { range: 3,act: (dispatch,unit,owner,target) => combatAttack(dispatch,unit,owner,target,true) };
const melee: Weapon = { range: 1,act: (dispatch,unit,owner,target) => combatAttack(dispatch,unit,owner,target,false) };
const dismantle: Weapon = { range: 1,act: (dispatch,unit,owner,target) =>
  createCreepActions(unit,owner,dispatch.arbiter).dismantle(target as Structure) };

function weapon(unit: Creep,target: MissionContact): Weapon | undefined {
  if (unit.getActiveBodyparts(RANGED_ATTACK)) return ranged;
  if (unit.getActiveBodyparts(ATTACK)) return melee;
  if ('structureType' in target && unit.getActiveBodyparts(WORK)) return dismantle;
  return undefined;
}

function kite(dispatch: Dispatch,unit: Creep,owner: string,targets: readonly MissionContact[]): boolean {
  const threats = targets.filter((target): target is Creep => 'body' in target && target.getActiveBodyparts(ATTACK) > 0);
  if (!threats.length || threats.every(target => unit.pos.getRangeTo(target) > 2)) return false;
  const { matrix } = observeCostMatrix(unit.room.name,{ roadCost: 1,avoidUnits: true,ignoreUnitId: unit.id });
  const terrain = Game.map.getRoomTerrain(unit.room.name);
  const spacing = ({ x,y }: { x: number; y: number }) => Math.min(...threats.map(target => target.pos.getRangeTo(x,y)));
  const current = spacing(unit.pos);
  const retreat = adjacentTiles(unit.pos).filter(tile => insideRoom(tile,1) && terrain.get(tile.x,tile.y) !== TERRAIN_MASK_WALL
    && matrix?.get(tile.x,tile.y) !== 255 && spacing(tile) > current).sort((a,b) => spacing(b)-spacing(a))[0];
  if (!retreat) return false;
  dispatch.movement.move(unit,{ owner,destination: { room: unit.room.name,...retreat },range: 0,policy: missionMovement });
  return true;
}

export function healMissionRoster(dispatch: Dispatch,unit: Creep,owner: string,roster: readonly Creep[]) {
  if (!unit.getActiveBodyparts(HEAL)) return;
  const target = roster.filter(member => member.hits < member.hitsMax && unit.pos.inRangeTo(member,3))
    .sort((a,b) => a.hits/a.hitsMax-b.hits/b.hitsMax || a.name.localeCompare(b.name))[0];
  if (!target) return;
  dispatch.arbiter.issue(unit.name,owner,['heal'],() => unit.pos.isNearTo(target) ? unit.heal(target) : unit.rangedHeal(target),code => code === OK);
}
