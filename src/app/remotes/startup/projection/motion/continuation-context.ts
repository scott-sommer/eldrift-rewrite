import type { Position } from '../../../../../capabilities/movement/step';
import { nativeRemoteRoute } from '../../../native-route';
import { nativeRemoteTraversalFor } from '../../../management/policy';
import { createIntelStore } from '../../../../../features/intel/store';
import { createRemoteLegPreparation } from '../../../assessment/travel';
import { prepareRemoteMatrices } from '../../../assessment/matrices';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../../config/model';
import type { PaidUnitContext } from '../../motion-observation/model';
import type { PaidCourierOpening } from '../../motion-observation/opening-model';
import type { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
type Route = typeof nativeRemoteRoute;
type Corridor = ReturnType<typeof createContinuationCorridors>;
export function createContinuationCorridors(state: StatePort,snapshots: ReturnType<typeof createMatrixSnapshots>) {
  const routes = new WeakMap<Readonly<RuntimeConfig>,Map<string,NonNullable<ReturnType<Route>>>>();
  const corridors = new Map<string,ReturnType<typeof captureCorridor>>();
  const epoch = Game.time;
  return { route(config: Readonly<RuntimeConfig>,origin: string,target: string,policy: Parameters<Route>[3],guard: () => boolean) {
    if (Game.time !== epoch || !guard()) return undefined;
    const byPair = routes.get(config) ?? new Map();
    routes.set(config,byPair);
    const key = JSON.stringify([origin,target,policy]);
    const route = byPair.get(key) ?? nativeRemoteRoute(state,origin,target,policy,config.remoteMaximumRouteRooms,false,guard);
    if (route) byPair.set(key,route);
    return route;
  }, geometry(rooms: string[],maximumOps: number) {
    const key = JSON.stringify([rooms,maximumOps]);
    const corridor = corridors.get(key) ?? captureCorridor(state,rooms,maximumOps,snapshots);
    corridors.set(key,corridor);
    return corridor;
  } };
}

function captureCorridor(state: StatePort,rooms: string[],maximumOps: number,snapshots: ReturnType<typeof createMatrixSnapshots>) {
  const intel = createIntelStore(state),epoch = Game.time,facts = { intel: (room: string) => intel.peek(room,epoch).record };
  return { facts,matrices: prepareRemoteMatrices(facts,rooms,1,snapshots),prepareLeg: createRemoteLegPreparation(facts,rooms,maximumOps,snapshots) };
}

export function paidContinuationContext(state: StatePort,context: PaidUnitContext,basis: PaidCourierOpening,config: Readonly<RuntimeConfig>,snapshots: ReturnType<typeof createMatrixSnapshots>,guard: () => boolean,anchor?: { origin: Position; destination: string },corridor: Corridor = createContinuationCorridors(state,snapshots)) {
  const username = Game.rooms[context.cohort.home]?.controller?.owner?.username;
  if (!username) return { status: 'deferred' as const,reason: 'continuation-home' };
  const policy = nativeRemoteTraversalFor(username,config);
  const base = corridor.route(config,context.cohort.home,context.cohort.room,policy,guard);
  const destination = anchor?.destination ?? (basis.continuation.stage === 'deliver' ? context.plan.home : context.plan.room);
  const origin = anchor?.origin ?? (basis.continuation.stage === 'spawning' ? context.plan.spawn.exit : basis.observed.position);
  const active = corridor.route(config,origin.room,destination,policy,guard);
  if (!base?.allowedRooms || !active?.allowedRooms) return { status: 'deferred' as const,reason: 'continuation-route' };
  const rooms = [...new Set([...base.allowedRooms,...active.allowedRooms])];
  if (rooms.length > config.remoteMaximumRouteRooms) return { status: 'deferred' as const,reason: 'continuation-room-bound' };
  if (!guard()) return { status: 'deferred' as const,reason: 'budget' };
  const intel = createIntelStore(state);
  if (rooms.some(room => !Game.rooms[room] && !intel.peek(room,Game.time).record.summary)) return { status: 'deferred' as const,reason: 'continuation-room-facts' };
  return { status: 'ready' as const,rooms,activeRoute: active,...corridor.geometry(rooms,config.remoteMaximumPathOps),version: JSON.stringify([base.version,active.version]) };
}
