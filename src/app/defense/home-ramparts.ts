import { observeCostMatrix } from '../../adapters/screeps/cost-matrix';
import { assignRampartPosts } from '../../features/defense/rampart-posts';
import type { DefenderPosition,RampartPost } from '../../features/defense/rampart-posts';
import type { HomeDefenderRole } from '../../features/defense/home-response';
import { defenderReady } from './home-defender';

export interface HomeGuard { unit: Creep; owner: string; role: HomeDefenderRole }

export function planHomeRamparts(room: Room,guards: readonly HomeGuard[],threats: readonly Creep[]) {
  const result = new Map<string,RoomPosition>();
  if (!guards.length || !threats.length) return result;
  const defenders = deployableGuards(room.name,guards);
  if (!defenders.length) return result;
  const posts = observePosts(room);
  const assignments = assignRampartPosts(defenders,posts,threats.map(unit => unit.pos));
  const byId = new Map(posts.map(post => [post.id,post]));
  for (const [unit,id] of assignments) {
    const tile = byId.get(id)!;
    result.set(unit,new RoomPosition(tile.x,tile.y,room.name));
  }
  return result;
}

function deployableGuards(room: string,guards: readonly HomeGuard[]): DefenderPosition[] {
  return guards.filter(({ unit,role }) => unit.room.name === room && !unit.spawning && defenderReady(unit,role))
    .map(({ unit,role }) => ({ id: unit.id,x: unit.pos.x,y: unit.pos.y,range: role === 'ranged' ? 3 : 1 }));
}

function observePosts(room: Room): RampartPost[] {
  const occupants = new Map([...room.find(FIND_CREEPS),...room.find(FIND_POWER_CREEPS)]
    .map(unit => [tileKey(unit.pos),unit.id]));
  const { matrix } = observeCostMatrix(room.name,{ roadCost: 1,avoidUnits: false });
  return room.find(FIND_MY_STRUCTURES).filter((structure): structure is StructureRampart =>
    structure.structureType === STRUCTURE_RAMPART && usable(structure as StructureRampart,matrix))
    .map(structure => {
      const { x,y } = structure.pos, occupant = occupants.get(tileKey(structure.pos));
      return { id: structure.id,x,y,hits: structure.hits,...(occupant ? { occupant } : {}) };
    });
}

function tileKey({ x,y }: RoomPosition) { return x*50+y; }

function usable(rampart: StructureRampart,matrix: CostMatrix | undefined) {
  const { x,y } = rampart.pos;
  return !rampart.isPublic && x > 0 && x < 49 && y > 0 && y < 49
    && rampart.hits > 0 && matrix?.get(x,y) !== 255;
}
