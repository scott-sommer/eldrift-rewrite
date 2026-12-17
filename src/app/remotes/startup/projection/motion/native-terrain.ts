import type { Position } from '../../../../../capabilities/movement/step';
import type { prepareRemoteMatrices } from '../../../assessment/matrices';
import type { MotionGeometryEnvironment } from './model';

type PreparedMatrices = Pick<ReturnType<typeof prepareRemoteMatrices>,'version' | 'matrix'>;
interface RoomGeometry {
  matrix: Exclude<ReturnType<PreparedMatrices['matrix']>,false>;
  terrain: RoomTerrain;
}

/** Keep one private matrix and terrain handle per admitted room for this compilation. */
export function nativeMotionEnvironment(matrices: PreparedMatrices,rooms: readonly string[]): MotionGeometryEnvironment {
  const admitted = new Set(rooms),saved = new Map<string,RoomGeometry | false>();
  return { topology: matrices.version,rate: position => observeRate(position,admitted,saved,matrices) };
}

function observeRate(position: Position,rooms: ReadonlySet<string>,saved: Map<string,RoomGeometry | false>,matrices: PreparedMatrices): 1 | 2 | 10 | undefined {
  if (!rooms.has(position.room)) return undefined;
  const geometry = saved.get(position.room) ?? openGeometry(position.room,matrices);
  saved.set(position.room,geometry);
  if (!geometry) return undefined;
  const cost = geometry.matrix.get(position.x,position.y);
  if (cost === 255) return undefined;
  const terrain = geometry.terrain.get(position.x,position.y);
  if (terrain & TERRAIN_MASK_WALL) return undefined;
  return cost === 1 ? 1 : terrain & TERRAIN_MASK_SWAMP ? 10 : 2;
}

function openGeometry(room: string,matrices: PreparedMatrices): RoomGeometry | false {
  const matrix = matrices.matrix(room);
  return matrix ? { matrix,terrain: Game.map.getRoomTerrain(room) } : false;
}
