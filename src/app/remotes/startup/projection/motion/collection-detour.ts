import { nativeMotionEnvironment } from './native-terrain';
import { createMotionTerrain } from './terrain';
import { prepareRemoteLeg } from '../../../assessment/travel';
import { prepareRemoteMatrices } from '../../../assessment/matrices';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createIntelStore } from '../../../../../features/intel/store';
import { createTransitPlan,normalizeTransitPath } from '../../../../../capabilities/movement/transit/plan';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import { startupTravelLegs } from '../../../../../features/remotes/startup/travel-plan';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { Position } from '../../../../../capabilities/movement/step';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { NativeMotionQuote } from './model';

type Route = StartupProjectMotionInput['routes'][number];
type CollectionDetour = NonNullable<Route['collectionDetour']>;
interface PeerService { collection: Position; station: Position }

type CollectionLeg = 'empty' | 'loaded';
interface PreparedBypass {
  name: CollectionLeg;
  prefix: Position[];
  origin: Position;
  search: Extract<ReturnType<typeof prepareRemoteLeg>,{ status: 'ready' }>;
}

export function prepareCollectionDetours(state: StatePort,quote: NativeMotionQuote,
  peers: readonly PeerService[],maximumOps: number,guard: () => boolean,snapshots = createMatrixSnapshots()) {
  if (!peers.length || !guard()) return undefined;
  const intel = createIntelStore(state),context = { intel: (room: string) => intel.peek(room,Game.time).record };
  const rooms = [...quote.rooms];
  const matrices = prepareRemoteMatrices(context,rooms,1,snapshots);
  const environment = nativeMotionEnvironment(matrices,rooms);
  const collectionTiles = new Set(peers.map(peer => tileKey(peer.collection)));
  const blocked = peers.flatMap(peer => [peer.collection,peer.station]);
  const blockedTiles = new Set(blocked.map(tileKey)),legs = startupTravelLegs(quote.plan);
  const bypasses: PreparedBypass[] = [];
  for (const [name,index] of [['empty',3],['loaded',4]] as const) {
    const request = legs[index]!,quoted = quote.legs[index]?.path;
    if (!quoted) continue;
    const path = normalizeTransitPath(request.origin,quoted);
    if (!path.some(tile => collectionTiles.has(tileKey(tile)))) continue;
    const crossing = path.findIndex(tile => blockedTiles.has(tileKey(tile)));
    const prefix = path.slice(0,crossing),origin = { ...(prefix.at(-1) ?? request.origin) };
    const search = prepareRemoteLeg(context,{ ...request,origin,blocked: [...(request.blocked ?? []),...blocked],clock: 'action' },rooms,maximumOps,snapshots,guard);
    if (search.status === 'ready') bypasses.push({ name,prefix,origin,search });
  }
  return (admit: () => boolean) => measureCollectionDetours(bypasses,createMotionTerrain(environment),admit);
}

function* measureCollectionDetours(bypasses: readonly PreparedBypass[],
  terrain: ReturnType<typeof createMotionTerrain>,guard: () => boolean) {
  const paths = new Map<CollectionLeg,readonly Position[]>();
  for (const { name,prefix,origin,search } of bypasses) {
    const measured = search.measure(guard);
    if (measured.status === 'complete' && measured.path && !terrain.path(origin,measured.path,guard)) paths.set(name,[...prefix,...measured.path]);
    yield;
  }
  const measuredTerrain = terrain.result();
  return (motion: StartupProjectMotionInput): StartupProjectMotionInput => {
    if (!paths.size || !motion.routes.length) return motion;
    const facts = new Map([...motion.terrain,...measuredTerrain].map(fact => [tileKey(fact.position),fact]));
    return { ...motion,terrain: [...facts.values()],routes: motion.routes.map(route => withPaths(route,paths)) };
  };
}

function withPaths(route: Route,paths: ReadonlyMap<'empty' | 'loaded',readonly Position[]>): Route {
  const collectionDetour: CollectionDetour = {};
  for (const [name,path] of paths) collectionDetour[name] = createTransitPlan({ ...route[name],path });
  return { ...route,collectionDetour };
}
