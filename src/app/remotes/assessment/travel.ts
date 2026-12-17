import type { StaticTravelLeg } from '../../../capabilities/movement/path-model';
import { pathTravelClock } from '../../../adapters/screeps/path-travel-clock';
import { validWorldPosition } from '../../../core/geometry/world-position';
import { plannedMobility } from '../../../adapters/screeps/travel-estimate';
import { createNativePathSearch } from '../../../adapters/screeps/path-search';
import type { createMatrixSnapshots } from '../../../adapters/screeps/matrix-snapshots';
import type { BodyPart } from '../../../capabilities/spawning/body';
import type { Position } from '../../../capabilities/movement/step';
import { prepareRemoteMatrices } from './matrices';
import type { RemoteEstimateContext, RemoteTravelResult } from '../../../features/remotes/assessment-model';
export interface RemoteLegRequest { origin: Position; destination: Position; body: readonly BodyPart[]; load: number; range?: number; blocked?: readonly Position[]; clock?: 'action' }
export function measureRemoteTravel(context: RemoteEstimateContext, origin: Position, rooms: string[], maximumOps: number,
  snapshots: ReturnType<typeof createMatrixSnapshots>, guard: () => boolean): RemoteTravelResult {
  const { miner,hauler } = context.request.economics;
  const search = (leg: RemoteLegRequest) => measureRemoteLeg(context,leg,rooms,maximumOps,snapshots,guard);
  const mining = search({ origin,destination: context.target,body: miner.body,load: 0 });
  if (mining.status !== 'complete') return mining;
  const outbound = search({ origin,destination: context.target,body: hauler.body,load: 0 });
  if (outbound.status !== 'complete') return outbound;
  const capacity = hauler.body.filter(part => part === 'carry').length * 50;
  const inbound = search({ origin: outbound.arrival,destination: origin,body: hauler.body,load: capacity });
  if (inbound.status !== 'complete') return inbound;
  const returningMiner = search({ origin: mining.arrival,destination: origin,body: miner.body,load: miner.body.filter(part => part === 'carry').length*50 });
  if (returningMiner.status !== 'complete') return returningMiner;
  return { status: 'complete',minerReturnTicks: returningMiner.ticks,minerTicks: mining.ticks,outboundTicks: outbound.ticks,returnTicks: inbound.ticks,
    rooms: [...rooms],operations: mining.operations+outbound.operations+inbound.operations+returningMiner.operations };
}
type LegResult = ({ status: 'complete' } & StaticTravelLeg) | { status: 'deferred'; reason: string };

export function measureRemoteLeg(context: Pick<RemoteEstimateContext, 'intel'>,leg: RemoteLegRequest,rooms: string[],maximumOps: number,
  snapshots: ReturnType<typeof createMatrixSnapshots>,guard: () => boolean): LegResult {
  const prepared = prepareRemoteLeg(context,leg,rooms,maximumOps,snapshots,guard);
  return prepared.status === 'ready' ? prepared.measure(guard) : prepared;
}

/** Capture a detached search request while visibility and topology belong to the observation. */
export function prepareRemoteLeg(context: Pick<RemoteEstimateContext, 'intel'>,leg: RemoteLegRequest,rooms: readonly string[],maximumOps: number,
  snapshots: ReturnType<typeof createMatrixSnapshots>,guard: () => boolean) {
  return createRemoteLegPreparation(context,rooms,maximumOps,snapshots)(leg,guard);
}

/** Share static matrices and action-clock terrain among legs captured in the same corridor. */
export function createRemoteLegPreparation(context: Pick<RemoteEstimateContext,'intel'>,rooms: readonly string[],maximumOps: number,
  snapshots: ReturnType<typeof createMatrixSnapshots>) {
  const epoch = Game.time;
  const matrices = new Map<number,ReturnType<typeof prepareRemoteMatrices>>();
  const terrain = new Map<number,ReturnType<typeof capturedTerrainRates>>();
  return (leg: RemoteLegRequest,guard: () => boolean) => {
    if (Game.time !== epoch || !guard()) return { status: 'deferred' as const,reason: 'admission' };
    const mobility = plannedMobility(leg.body,leg.load);
    if (!mobility.mobile) return { status: 'deferred' as const,reason: 'immobile' };
    const roadCost = mobility.roadCost;
    const prepared = matrices.get(roadCost) ?? prepareRemoteMatrices(context,rooms,roadCost,snapshots);
    matrices.set(roadCost,prepared);
    let rates = terrain.get(roadCost);
    if (leg.clock === 'action' && !rates) {
      rates = capturedTerrainRates(rooms,prepared,roadCost);
      terrain.set(roadCost,rates);
    }
    return bindRemoteLeg(leg,rooms,maximumOps,mobility,prepared,leg.clock === 'action' ? rates : undefined);
  };
}

function bindRemoteLeg(leg: RemoteLegRequest,rooms: readonly string[],maximumOps: number,mobility: Extract<ReturnType<typeof plannedMobility>,{ mobile: true }>,
  matrices: ReturnType<typeof prepareRemoteMatrices>,rates: ReturnType<typeof capturedTerrainRates> | undefined) {
  const blocked = (leg.blocked ?? []).map(point => ({ ...point }));
  const request = { origin: { ...leg.origin },destination: { ...leg.destination },range: leg.range ?? 1,allowedRooms: [...rooms],
    profile: { id: 'remote-static',plainCost: mobility.plainCost,swampCost: mobility.swampCost,maxOps: maximumOps,maxRooms: rooms.length },
    topologyVersion: JSON.stringify([matrices.version,blocked]),policyVersion: 'remote-assessment-v1' };
  const search = createNativePathSearch(legMatrices(matrices,blocked));
  return { status: 'ready' as const,measure(admit: () => boolean): LegResult {
    if (!admit()) return { status: 'deferred',reason: 'admission' };
    const result = search(request);
    if (result.status !== 'complete') return { status: 'deferred',reason: 'path-incomplete' };
    const ticks = rates ? pathTravelClock(request.origin,result.path,mobility,rates) : result.cost;
    if (ticks === undefined) return { status: 'deferred',reason: 'path-clock' };
    return { status: 'complete',ticks,operations: result.operations,arrival: { ...(result.path.at(-1) ?? request.origin) },path: result.path.map(point => ({ ...point })) };
  } };
}

/** Request-local overlays never change shared topology snapshots or another body's measurement. */
function legMatrices(matrices: ReturnType<typeof prepareRemoteMatrices>, blocked: readonly Position[] = []) {
  if (blocked.length > 64 || !blocked.every(validWorldPosition)) throw new Error('Invalid remote leg exclusions');
  return (room: string) => {
    const matrix = matrices.matrix(room);
    if (matrix) for (const point of blocked.filter(point => point.room === room)) matrix.set(point.x,point.y,255);
    return matrix;
  };
}

function capturedTerrainRates(rooms: readonly string[],matrices: ReturnType<typeof prepareRemoteMatrices>,roadCost: number) {
  const terrains = new Map(rooms.map(room => [room,Game.map.getRoomTerrain(room)]));
  return (point: Position): 1 | 2 | 10 => {
    if (matrices.cost(point.room,point.x,point.y) === roadCost) return 1;
    return terrains.get(point.room)!.get(point.x,point.y) & TERRAIN_MASK_SWAMP ? 10 : 2;
  };
}
