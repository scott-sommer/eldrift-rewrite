import type { Position } from '../../../../../capabilities/movement/step';
import type { prepareRemoteMatrices } from '../../../assessment/matrices';
import type { MotionGeometryEnvironment } from './model';

type PreparedMatrices = Pick<ReturnType<typeof prepareRemoteMatrices>,'version' | 'matrix'> &
  Partial<Pick<ReturnType<typeof prepareRemoteMatrices>,'cost'>>;

/** Capture static terrain handles before later compilation stages can run. */
export function nativeMotionEnvironment(matrices: PreparedMatrices,rooms: readonly string[]): MotionGeometryEnvironment {
  const blocked = TERRAIN_MASK_WALL,swamp = TERRAIN_MASK_SWAMP;
  const geometry = new Map([...new Set(rooms)].map(room => [room,{
    cost: captureCost(matrices,room),terrain: Game.map.getRoomTerrain(room),
  }]));
  return { topology: matrices.version,rate(position: Position) {
    const facts = geometry.get(position.room);
    if (!facts) return undefined;
    const cost = facts.cost(position.x,position.y),terrain = facts.terrain.get(position.x,position.y);
    if (cost === undefined || cost === 255 || terrain & blocked) return undefined;
    return cost === 1 ? 1 : terrain & swamp ? 10 : 2;
  } };
}

function captureCost(matrices: PreparedMatrices,room: string) {
  const { cost } = matrices;
  if (cost) return (x: number,y: number) => cost(room,x,y);
  const matrix = matrices.matrix(room);
  return (x: number,y: number) => matrix ? matrix.get(x,y) : undefined;
}
