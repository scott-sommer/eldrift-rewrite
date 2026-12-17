import { homeDefenderInRecovery } from './defense/home-defender';
import type { RuntimeConfig } from '../config/model';
import { planTowerActions } from '../capabilities/defense/tower-policy';
import type { TowerActionKind,TowerIntent,TowerTarget } from '../capabilities/defense/tower-policy';
import type { RoomView } from '../world/model';
import type { createNativeDispatch } from './native-dispatch';
import type { RoomFeature } from './runtime-model';

export function createNativeTowerDefense(dispatch: ReturnType<typeof createNativeDispatch>): RoomFeature {
  return { id: 'tower-defense',scope: 'owned',urgency: 'urgent',interval: 1,run({ room,config }) {
    if (config.values.towerDefenseEnabled && room.structuresByType.has(STRUCTURE_TOWER)) operate(room,config.values,dispatch);
  } };
}

function operate(view: RoomView,settings: Readonly<RuntimeConfig>,dispatch: ReturnType<typeof createNativeDispatch>) {
  const room = Game.rooms[view.name];
  if (!room?.controller?.my) return;
  const towers = observeTowers(room);
  if (!towers.length) return;
  const { hostile,injured } = observeUnits(room,view);
  const repairFunded = !room.storage || room.storage.store.energy > settings.towerRepairStorageFloor;
  const repairs = repairFunded && !hostile.length ? repairTargets(room,settings) : [];
  const intents = planTowerActions(towers.map(tower => ({ id: tower.id,x: tower.pos.x,y: tower.pos.y,energy: tower.store.energy })),
    hostile,injured,repairs,{ repairFunded,combatHealLimit: settings.towerCombatHealLimit,energyCost: TOWER_ENERGY_COST,reserve: settings.towerRepairEnergyFloor,amount });
  for (const intent of intents) execute(dispatch,intent,'tower-defense:' + room.name);
}

function observeTowers(room: Room) {
  return room.find(FIND_MY_STRUCTURES).filter((structure): structure is StructureTower =>
    structure.structureType === STRUCTURE_TOWER && structure.isActive() && structure.store.energy >= TOWER_ENERGY_COST);
}

function execute(dispatch: ReturnType<typeof createNativeDispatch>,intent: TowerIntent,owner: string) {
  const tower = Game.getObjectById(intent.tower as Id<StructureTower>);
  const target = Game.getObjectById(intent.target as Id<Creep | Structure>);
  if (tower && target) dispatch.structures.tower(tower,target,intent.kind,owner);
}

function observeUnits(room: Room,view: RoomView) {
  const threats = new Set(view.threats.map(unit => unit.id));
  const units = room.find(FIND_CREEPS);
  return { hostile: units.filter(unit => threats.has(unit.id)).map(unit => mark(unit,0,0)),
    injured: units.filter(unit => !threats.has(unit.id) && unit.hits < unit.hitsMax).map(healingTarget) };
}

function healingTarget(unit: Creep): TowerTarget {
  const identity = unit.my ? unit.memory.population : undefined;
  const homeGuard = identity?.home === unit.room.name && typeof identity.owner === 'string'
    && identity.owner.startsWith('home-defense:');
  const target = mark(unit,unit.hitsMax,0);
  return homeGuard && homeDefenderInRecovery(unit) ? { ...target,recovery: true } : target;
}

function repairTargets(room: Room,settings: Readonly<RuntimeConfig>): TowerTarget[] {
  return room.find(FIND_STRUCTURES).flatMap(structure => {
    const repair = repairGoal(structure,settings);
    return repair && structure.hits < repair.goal ? [mark(structure,repair.goal,repair.priority)] : [];
  });
}

function repairGoal(structure: Structure,settings: Readonly<RuntimeConfig>) {
  if (structure.structureType === STRUCTURE_ROAD) return { priority: 2,goal: Math.ceil(structure.hitsMax*0.5) };
  if (structure.structureType === STRUCTURE_CONTAINER) return { priority: 3,goal: Math.ceil(structure.hitsMax*0.9) };
  if (structure.structureType !== STRUCTURE_RAMPART || !(structure as StructureRampart).my) return;
  if (structure.hits < 1000) return { priority: 0,goal: Math.min(1000,structure.hitsMax) };
  if (structure.hits > settings.towerRampartFloor) return { priority: 1,goal: Math.min(settings.towerRampartTarget,structure.hitsMax) };
}

function mark(target: Creep | Structure,goal: number,priority: number): TowerTarget {
  return { id: target.id,x: target.pos.x,y: target.pos.y,hits: target.hits,goal,priority };
}

function amount(kind: TowerActionKind,range: number) {
  const base = { attack: TOWER_POWER_ATTACK,heal: TOWER_POWER_HEAL,repair: TOWER_POWER_REPAIR }[kind];
  const falloff = Math.min(1,Math.max(0,(range-TOWER_OPTIMAL_RANGE)/(TOWER_FALLOFF_RANGE-TOWER_OPTIMAL_RANGE)));
  return Math.floor(base*(1-TOWER_FALLOFF*falloff));
}
