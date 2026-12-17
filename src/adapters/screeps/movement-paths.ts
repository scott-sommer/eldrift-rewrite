import { spawnExitAvoidance } from './spawn-exits';
import { movementAvoidance } from './movement-avoidance';
import { createRoomRouter } from '../../capabilities/movement/room-route';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import type { PathRequest, PathSearch } from '../../capabilities/movement/path-model';
import type { Position } from '../../capabilities/movement/step';
import type { MovementView } from '../../capabilities/movement/step';
import { createMatrixSnapshots } from './matrix-snapshots';
import { createNativePathSearch } from './path-search';
import { findRoomRoute } from './room-route';
import { creepMobility } from './mobility';
export interface MovementPathTiming {
  unit: string;
  phase: 'prepare' | 'search';
  origin: string;
  destination: string;
  cpu: number;
  operations?: number;
}
type PathObserver = (timing: MovementPathTiming) => void;

export function createMovementPaths(additionalAvoidance: (name: string) => readonly Position[] = () => []) {
  const snapshots = createMatrixSnapshots();
  const route = createRoomRouter(findRoomRoute);
  const searches = new WeakMap<PathRequest, PathSearch>();
  let observe: PathObserver | undefined;
  return { watchPath(observer: PathObserver) { observe = observer; },
    prepare(creep: Creep, view: MovementView, avoidUnits: boolean, policy: RoutePolicy, avoid: readonly Position[] = []): PathRequest {
      const observer = view.position.room !== view.destination.room ? observe : undefined;
      const start = observer ? Game.cpu.getUsed() : 0;
      const mobility = creepMobility(creep);
      if (!mobility.mobile) throw new Error('Cannot prepare an immobile creep');
      const result = route(view.position.room, view.destination.room, policy);
      const rooms = result.status === 'complete' ? result.rooms : [];
      const prepared = movementAvoidance(snapshots.prepare(rooms, { roadCost: mobility.roadCost, avoidUnits, ignoreUnitId: creep.id }), [...avoid,...spawnExitAvoidance(creep.name,view.destination),...additionalAvoidance(creep.name)],new Set(rooms));
      const request: PathRequest = {
        origin: view.position, destination: view.destination, range: view.range,
        profile: { id: 'body', plainCost: mobility.plainCost, swampCost: mobility.swampCost, maxOps: 4000, maxRooms: policy.maximumRooms },
        topologyVersion: prepared.version, policyVersion: policy.version, allowedRooms: rooms,
      };
      const search = createNativePathSearch(prepared.matrix);
      if (observer) {
        const identity = { unit: creep.name,origin: view.position.room,destination: view.destination.room };
        observer({ ...identity,phase: 'prepare',cpu: Game.cpu.getUsed()-start });
        searches.set(request,timedSearch(search,observer,identity));
      } else searches.set(request,search);
      return request;
    },
    search: ((request) => {
      const search = searches.get(request);
      if (!search) throw new Error('Path request was not prepared by this service');
      return search(request);
    }) satisfies PathSearch,
    snapshots,
  };
}

function timedSearch(search: PathSearch,observe: PathObserver,identity: Pick<MovementPathTiming,'unit' | 'origin' | 'destination'>): PathSearch {
  return request => {
    const start = Game.cpu.getUsed(), result = search(request);
    const cpu = Game.cpu.getUsed()-start;
    observe({ ...identity,phase: 'search',cpu,...('operations' in result ? { operations: result.operations } : {}) });
    return result;
  };
}
