import { nativeMotionEnvironment } from './native-terrain';
import { createMotionTerrain } from './terrain';
import { measureRemoteLeg } from '../../../assessment/travel';
import { prepareRemoteMatrices } from '../../../assessment/matrices';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createIntelStore } from '../../../../../features/intel/store';
import { createTransitPlan } from '../../../../../capabilities/movement/transit/plan';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import { startupTravelLegs } from '../../../../../features/remotes/startup/travel-plan';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { Position } from '../../../../../capabilities/movement/step';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { NativeMotionQuote } from './model';

type Route = StartupProjectMotionInput['routes'][number];
type CollectionDetour = NonNullable<Route['collectionDetour']>;
interface PeerService { collection: Position; station: Position }

/** Capture an alternative only for fixed legs that cross another source's service tile. */
export function bindCollectionDetours(state: StatePort,quote: NativeMotionQuote,motion: StartupProjectMotionInput,
  peers: readonly PeerService[],maximumOps: number,guard: () => boolean,snapshots = createMatrixSnapshots()): StartupProjectMotionInput {
  const first = motion.routes[0];
  if (!first || !peers.length || !guard()) return motion;
  const intel = createIntelStore(state),context = { intel: (room: string) => intel.peek(room,Game.time).record };
  const rooms = [...quote.rooms];
  const matrices = prepareRemoteMatrices(context,rooms,1,snapshots);
  const terrain = createMotionTerrain(nativeMotionEnvironment(matrices,rooms));
  const avoided = new Set(peers.map(peer => tileKey(peer.collection)));
  const blocked = peers.flatMap(peer => [peer.collection,peer.station]);
  const legs = startupTravelLegs(quote.plan);
  const paths = new Map<'empty' | 'loaded',readonly Position[]>();
  for (const [name,index] of [['empty',3],['loaded',4]] as const) {
    const primary = first[name],crossing = primary.path.findIndex(point => avoided.has(tileKey(point)));
    if (crossing < 0) continue;
    const prefix = primary.path.slice(0,crossing),request = legs[index]!;
    const origin = prefix.at(-1) ?? primary.origin;
    const measured = measureRemoteLeg(context,{ ...request,origin,blocked: [...(request.blocked ?? []),...blocked],clock: 'action' },rooms,maximumOps,snapshots,guard);
    if (measured.status === 'complete' && measured.path && !terrain.path(origin,measured.path,guard)) paths.set(name,[...prefix,...measured.path]);
  }
  if (!paths.size) return motion;
  const facts = new Map([...motion.terrain,...terrain.result()].map(fact => [tileKey(fact.position),fact]));
  return { ...motion,terrain: [...facts.values()],routes: motion.routes.map(route => withPaths(route,paths)) };
}

function withPaths(route: Route,paths: ReadonlyMap<'empty' | 'loaded',readonly Position[]>): Route {
  const collectionDetour: CollectionDetour = {};
  for (const [name,path] of paths) collectionDetour[name] = createTransitPlan({ ...route[name],path });
  return { ...route,collectionDetour };
}
