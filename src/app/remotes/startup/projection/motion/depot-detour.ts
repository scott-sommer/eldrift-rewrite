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

/** Observe only the depot room. Capture local departure and equal-cost arrival bridges. */
export function prepareDepotDetours(state: StatePort,rooms: readonly string[],snapshots = createMatrixSnapshots()) {
  const intel = createIntelStore(state);
  const matrices = prepareRemoteMatrices({ intel: room => intel.peek(room,Game.time).record },rooms,1,snapshots);
  const environment = nativeMotionEnvironment(matrices,rooms);
  return (motion: StartupProjectMotionInput,guard: () => boolean) => bindDepotDetours(motion,environment.rate,guard);
}

function bindDepotDetours(motion: StartupProjectMotionInput,rate: (position: Position) => Terrain['rate'] | undefined,guard: () => boolean): StartupProjectMotionInput {
  if (!motion.routes.length || !guard()) return motion;
  const terrain = new Map(motion.terrain.map(fact => [tileKey(fact.position),fact]));
  const routes = motion.routes.map(route => {
    const alternate = guard() && depotAlternate(route,rate);
    const arrival = guard() && arrivalAlternate(route,rate);
    if (alternate) terrain.set(tileKey(alternate.position),alternate);
    if (arrival) terrain.set(tileKey(arrival.position),arrival);
    return {
      ...route,
      ...(alternate ? { depotDetour: createTransitPlan({ ...route.empty,path: [alternate.position,...route.empty.path.slice(1)] }) } : {}),
      ...(arrival ? { depotArrival: createTransitPlan({ ...route.loaded,path: [...route.loaded.path.slice(0,-2),arrival.position,route.loaded.path.at(-1)!] }) } : {}),
    };
  });
  return { ...motion,routes,terrain: [...terrain.values()] };
}

function depotAlternate(route: Route,rate: (position: Position) => Terrain['rate'] | undefined): Terrain | undefined {
  const { origin,path } = route.empty,[first,join] = path;
  if (!first || !join || first.room !== origin.room || join.room !== origin.room) return undefined;
  return bridgeChoices(origin,first,join,rate).sort((a,b) => a.rate-b.rate)[0];
}

function arrivalAlternate(route: Route,rate: (position: Position) => Terrain['rate'] | undefined): Terrain | undefined {
  const { origin,path } = route.loaded;
  if (path.length < 2) return undefined;
  const start = path.at(-3) ?? origin,first = path.at(-2)!,join = path.at(-1)!;
  if (start.room !== join.room || first.room !== join.room) return undefined;
  const requiredRate = rate(first);
  const used = new Set([origin,...path].map(tileKey));
  return bridgeChoices(start,first,join,rate).find(choice => choice.rate === requiredRate && !used.has(tileKey(choice.position)));
}

function bridgeChoices(origin: Position,first: Position,join: Position,rate: (position: Position) => Terrain['rate'] | undefined): Terrain[] {
  const choices: Terrain[] = [];
  for (const x of [origin.x-1,origin.x,origin.x+1]) for (const y of [origin.y-1,origin.y,origin.y+1]) {
    const point = { room: origin.room,x,y };
    if (!validBridge(point,origin,first,join)) continue;
    const cost = rate(point);
    if (cost) choices.push({ position: point,rate: cost });
  }
  return choices;
}

function validBridge(point: Position,origin: Position,first: Position,join: Position): boolean {
  return validWorldPosition(point) && !withinRange(point,origin,0) && !withinRange(point,first,0) &&
    !withinRange(point,join,0) && withinRange(point,join,1) && ![0,49].includes(point.x) && ![0,49].includes(point.y);
}
