import { createTransitPlan } from '../../../../../capabilities/movement/transit/plan';
import { withinRange } from '../../../../../capabilities/movement/path-model';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import { validWorldPosition } from '../../../../../core/geometry/world-position';
import { nativeMotionEnvironment } from './native-terrain';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createIntelStore } from '../../../../../features/intel/store';
import { prepareRemoteMatrices } from '../../../assessment/matrices';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { Position } from '../../../../../capabilities/movement/step';

type Route = StartupProjectMotionInput['routes'][number];
type Terrain = StartupProjectMotionInput['terrain'][number];

/** Observe only the depot room. A bypass must leave the depot and rejoin at the second measured step. */
export function bindDepotDetours(state: StatePort,motion: StartupProjectMotionInput,guard: () => boolean): StartupProjectMotionInput {
  if (!motion.routes.length || !guard()) return motion;
  const rooms = [...new Set(motion.routes.map(route => route.empty.origin.room))],intel = createIntelStore(state);
  const matrices = prepareRemoteMatrices({ intel: room => intel.peek(room,Game.time).record },rooms,1,createMatrixSnapshots());
  const environment = nativeMotionEnvironment(matrices,rooms);
  const terrain = new Map(motion.terrain.map(fact => [tileKey(fact.position),fact]));
  const routes = motion.routes.map(route => {
    const alternate = guard() && depotAlternate(route,environment.rate);
    if (!alternate) return route;
    terrain.set(tileKey(alternate.position),alternate);
    return { ...route,depotDetour: createTransitPlan({ ...route.empty,path: [alternate.position,...route.empty.path.slice(1)] }) };
  });
  return { ...motion,routes,terrain: [...terrain.values()] };
}

function depotAlternate(route: Route,rate: (position: Position) => Terrain['rate'] | undefined): Terrain | undefined {
  const { origin,path } = route.empty,[first,join] = path;
  if (!first || !join || first.room !== origin.room || join.room !== origin.room) return undefined;
  const choices: Terrain[] = [];
  for (const x of [origin.x-1,origin.x,origin.x+1]) for (const y of [origin.y-1,origin.y,origin.y+1]) {
    const point = { room: origin.room,x,y };
    if (!validBridge(point,origin,first,join)) continue;
    const cost = rate(point);
    if (cost) choices.push({ position: point,rate: cost });
  }
  return choices.sort((a,b) => a.rate-b.rate)[0];
}

function validBridge(point: Position,origin: Position,first: Position,join: Position): boolean {
  return validWorldPosition(point) && !withinRange(point,origin,0) && !withinRange(point,first,0) &&
    !withinRange(point,join,0) && withinRange(point,join,1) && ![0,49].includes(point.x) && ![0,49].includes(point.y);
}
