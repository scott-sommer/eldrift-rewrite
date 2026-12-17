import { stationInfrastructure } from './mining-station-infrastructure';
import type { MiningStation } from '../../capabilities/mining/station';
import { adjacentWorkTiles } from '../../capabilities/movement/work-tiles';
import type { Position } from '../../capabilities/movement/step';
import { nativeCostObservations } from './cost-observations';
import { movementPosition } from './movement-traffic';
function tileKey(tile: Pick<Position,'x' | 'y'>): number { return tile.y * 50 + tile.x; }

function stationAccess(room: Room) {
  const { roads,obstacles } = nativeCostObservations(room);
  const blocked = new Set(obstacles.map(tileKey)), paved = new Set(roads.map(tileKey));
  const terrain = Game.map.getRoomTerrain(room.name);
  return (position: Position) => adjacentWorkTiles(position).filter(tile => {
    const key = tileKey(tile);
    return !blocked.has(key) && (paved.has(key) || (terrain.get(tile.x,tile.y) & TERRAIN_MASK_WALL) === 0);
  });
}

/** Undefined means no vision, not an empty resource list. Risk and mineral throughput are assessment inputs. */
export function observeMiningStations(roomName: string, risk: MiningStation['risk'], mineralThroughput = 0): MiningStation[] | undefined {
  const room = Game.rooms[roomName];
  if (!room) return undefined;
  const accessTiles = stationAccess(room);
  const structures = room.find(FIND_STRUCTURES).sort((a, b) => a.id.localeCompare(b.id));
  const targets: (Source | Mineral)[] = [...room.find(FIND_SOURCES), ...room.find(FIND_MINERALS)];
  return targets.map(target => {
    const position = movementPosition(target.pos);
    const access = accessTiles(position);
    const energy = 'energy' in target;
    return {
      id: target.id, target: target.id, kind: energy ? 'energy' : 'mineral', resource: energy ? RESOURCE_ENERGY : target.mineralType,
      position, ...stationInfrastructure(access, target.pos, structures), risk,
      throughput: energy ? target.energyCapacity / ENERGY_REGEN_TIME : mineralThroughput,
      available: energy ? target.energy : target.mineralAmount, observedAt: Game.time,
      readyAt: Game.time + (target.ticksToRegeneration ?? 0),
    };
  });
}

