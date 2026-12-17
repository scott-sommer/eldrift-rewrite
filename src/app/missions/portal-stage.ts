import { observeCostMatrix } from '../../adapters/screeps/cost-matrix';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { movementArrived } from '../../capabilities/movement/step';
import type { Position } from '../../capabilities/movement/step';
import { adjacentTiles,insideRoom } from '../../core/geometry/local-grid';
import type { Outcome } from '../../core/execution/model';
import type { createNativeDispatch } from '../native-dispatch';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
interface Entrance { id: string; position: Position; landing: Position }
const rallyRange = 4;
const policy = { ...missionMovement,version: 'mission-portal' };

export function runPortalStage(dispatch: Dispatch,destination: Position,units: readonly Creep[],owner: string): Outcome {
  const outside = units.filter(unit => unit.room.name !== destination.room);
  if (!outside.length && units.every(unit => arrived(unit,destination))) return { status: 'done' };
  const portals = observedPortals();
  const entrances = portals.flatMap(portal => entranceFor(portal,destination.room));
  dispatch.activate();
  rallyArrivals(dispatch,units,destination,owner,portals,outside.length ? entrances : []);
  for (const unit of outside) approachPortal(dispatch,unit,entrances,portals,owner,destination.room);
  return { status: 'running' };
}

function observedPortals(): StructurePortal[] {
  return Object.values(Game.rooms).flatMap(view => view.find(FIND_STRUCTURES)
    .filter((item): item is StructurePortal => item.structureType === STRUCTURE_PORTAL));
}

function entranceFor(portal: StructurePortal,room: string): Entrance[] {
  const target = portal.destination;
  if (!target || !('roomName' in target) || target.roomName !== room || portal.pos.roomName === room) return [];
  if (portal.ticksToDecay === 0) return [];
  return [{ id: portal.id,position: movementPosition(portal.pos),landing: movementPosition(target) }];
}

function approachPortal(dispatch: Dispatch,unit: Creep,entrances: readonly Entrance[],portals: readonly StructurePortal[],owner: string,targetRoom: string) {
  const entrance = nearestEntrance(unit,entrances);
  if (!entrance || !readyForEntrance(dispatch,unit,entrance,owner)) return;
  const avoid = portals.filter(portal => portal.id !== entrance.id).map(portal => movementPosition(portal.pos));
  dispatch.movement.move(unit,{ owner,destination: entrance.position,range: 0,policy: { ...policy,blockedRooms: [targetRoom] },avoid });
}

function readyForEntrance(dispatch: Dispatch,unit: Creep,entrance: Entrance,owner: string): boolean {
  if (unit.room.name !== entrance.position.room || !unit.pos.inRangeTo(entrance.position.x,entrance.position.y,1)) return true;
  return !unit.fatigue && !blockedLanding(entrance.landing) && dispatch.reservePortalLanding(entrance.landing,owner);
}

function nearestEntrance(unit: Creep,entrances: readonly Entrance[]): Entrance | undefined {
  const local = entrances.filter(entrance => entrance.position.room === unit.room.name);
  if (local.length) return local.sort((a,b) => unit.pos.getRangeTo(a.position.x,a.position.y)-unit.pos.getRangeTo(b.position.x,b.position.y) || a.id.localeCompare(b.id))[0];
  const distance = (entry: Entrance) => Game.map.getRoomLinearDistance(unit.room.name,entry.position.room);
  return [...entrances].sort((a,b) => distance(a)-distance(b) || a.id.localeCompare(b.id))[0];
}

function blockedLanding(landing: Position): boolean {
  const view = Game.rooms[landing.room];
  return !!view?.lookForAt(LOOK_CREEPS,landing.x,landing.y).length
    || !!view?.lookForAt(LOOK_POWER_CREEPS,landing.x,landing.y).length;
}

function rallyArrivals(dispatch: Dispatch,units: readonly Creep[],destination: Position,owner: string,portals: readonly StructurePortal[],entrances: readonly Entrance[]) {
  const landings = entrances.map(entry => entry.landing);
  const avoid = [...landings,...portals.filter(portal => portal.pos.roomName === destination.room).map(portal => movementPosition(portal.pos))];
  for (const unit of units) {
    if (unit.room.name !== destination.room) continue;
    const landing = landings.find(tile => unit.pos.isEqualTo(tile.x,tile.y));
    if (landing) {
      const clear = clearanceTile(unit,landing,avoid);
      if (clear) dispatch.movement.move(unit,{ owner,destination: clear,range: 0,policy });
    } else if (!arrived(unit,destination)) dispatch.movement.move(unit,{ owner,destination,range: 2,policy,avoid });
  }
}

function clearanceTile(unit: Creep,landing: Position,landings: readonly Position[]): Position | undefined {
  const { matrix } = observeCostMatrix(landing.room,{ avoidUnits: true,roadCost: 1,ignoreUnitId: unit.id });
  const terrain = Game.map.getRoomTerrain(landing.room);
  const tile = adjacentTiles(landing).find(tile => insideRoom(tile,1) && terrain.get(tile.x,tile.y) !== TERRAIN_MASK_WALL
    && matrix?.get(tile.x,tile.y) !== 255 && !landings.some(stop => stop.x === tile.x && stop.y === tile.y));
  return tile && { ...tile,room: landing.room };
}

function arrived(unit: Creep,destination: Position): boolean {
  return movementArrived({ position: movementPosition(unit.pos),destination,range: rallyRange });
}
