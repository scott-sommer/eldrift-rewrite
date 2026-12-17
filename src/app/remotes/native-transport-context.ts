import type { RemoteServiceMovement } from './service-movement';
import type { TransportProbe } from './transport-probe';
import { selectedTransportSource, selectedTransportRequest } from './transport-service';
import type { RemoteTransportService } from './transport-service';
import { eligibleTransportSource, stationContainer, transportSources } from './native-transport-sources';
import type { RemoteTransportSource } from './native-transport-sources';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import { withinRange } from '../../capabilities/movement/path-model';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { StatePort } from '../../persistence/versioned-state';
import type { LogisticsRequest } from '../../capabilities/logistics/request';
import { createRemoteAssignmentStore } from '../../features/remotes/assignment-store';
import { remoteTransportAuthority, remoteTransportOwner, transportToken } from '../../features/remotes/transport-authority';
import type { RemoteTransportDemand } from '../../features/remotes/transport-authority';
import { createIntelStore } from '../../features/intel/store';
import { nativeCargoSink, nativeCargoSinks } from '../native-cargo-recovery';
import { createNativeRemoteMovement } from './native-movement';
import type { NativeRemoteOptions } from './native-movement';
import type { NativeRemoteBankingPolicy } from './native-banking';
import type { RemoteActorBinding } from './actor';
import type { createNativeDispatch } from '../native-dispatch';
export interface NativeRemoteTransportOptions extends NativeRemoteOptions {
  serviceMovement?: RemoteServiceMovement; trace?: TransportProbe; minimumBatch: number; requestLifetime: number; service?: RemoteTransportService; banking?: NativeRemoteBankingPolicy;
}
interface CollectionApproach { position: { room: string; x: number; y: number }; route: RoutePolicy; visible: boolean }
interface ImmediateCollection { actor: string; tick: number; demand: RemoteTransportDemand; view: CollectionApproach }

export function createNativeRemoteTransportContext(state: StatePort, dispatch: ReturnType<typeof createNativeDispatch>, binding: RemoteActorBinding, options: NativeRemoteTransportOptions) {
  if (![options.minimumBatch,options.requestLifetime].every(value => Number.isSafeInteger(value) && value >= 1)) throw new Error('Invalid remote transport limits');
  const assignments = createRemoteAssignmentStore(state), intel = createIntelStore(state);
  const travel = createNativeRemoteMovement(state,dispatch,options), policy = { terminalReserve: 0,...options.banking };
  let immediateCollection: ImmediateCollection | undefined;
  function current(input: RemoteTransportDemand | undefined): RemoteTransportDemand | undefined {
    const value = input && assignments.resolve(input,Game.time);
    return value?.kind === 'mine' && value.home === binding.home ? value : undefined;
  }
  function owns(request: LogisticsRequest): boolean {
    const value = remoteTransportAuthority(request.owner);
    return value?.home === binding.home && value.actor === binding.owner;
  }
  function authority(request: LogisticsRequest): RemoteTransportDemand | undefined {
    const token = transportToken(request);
    if (!token || token.home !== binding.home || token.actor !== binding.owner || !selectedTransportRequest(request,options.service)) return undefined;
    const value = assignments.resolve(token,Game.time);
    return value?.kind === 'mine' ? value : undefined;
  }
  /** The visit already resolved this demand. Native dispatch still reads the current lease independently. */
  function matchesCurrentTrip(request: LogisticsRequest,demand: RemoteTransportDemand | undefined): demand is RemoteTransportDemand {
    return !!demand && request.owner === remoteTransportOwner(demand,binding.owner)
      && request.expiresAt > Game.time && request.expiresAt <= demand.expiresAt && selectedTransportRequest(request,options.service);
  }
  function approach(creep: Creep, demand: RemoteTransportDemand) {
    const route = travel.route(creep,binding.home,demand.room);
    if (!route) return undefined;
    const summary = intel.peek(demand.room,Game.time).record.summary;
    if (!neutral(summary?.controller,creep.owner.username)) return undefined;
    const target = summary?.sources.find(source => source.id === demand.source);
    if (!target) return undefined;
    const position = { room: demand.room,x: target.x,y: target.y };
    return { position,route,visible: !!Game.rooms[demand.room] };
  }
  function source(creep: Creep, demand: RemoteTransportDemand) {
    const view = approach(creep,demand); if (!view) return undefined;
    const room = Game.rooms[demand.room];
    const service = options.service;
    if (!room || service && !withinRange(movementPosition(creep.pos),service.collection,0)) return { ...view,endpoint: undefined };
    const endpoint = service ? stationContainer(room,view.position,service.station) : transportSources(room,view.position)[0];
    return { ...view,endpoint };
  }
  function sinks() {
    const room = Game.rooms[binding.home];
    if (!room?.controller?.my || policy.acceptsResource && !policy.acceptsResource(RESOURCE_ENERGY)) return [];
    const selected = options.service && nativeCargoSink(room,options.service.endpoint,RESOURCE_ENERGY,policy.terminalReserve);
    const candidates = options.service ? selected ? [selected] : [] : nativeCargoSinks(room,RESOURCE_ENERGY,policy.terminalReserve);
    return candidates.filter(policy.acceptsSink ?? (() => true));
  }
  function route(creep: Creep, request: LogisticsRequest, phase: 'collect' | 'deliver') {
    const demand = authority(request);
    if (!demand || request.resource !== RESOURCE_ENERGY) return undefined;
    if (phase === 'deliver') return sinks().some(sink => sink.id === request.sink) ? travel.route(creep,binding.home,binding.home,true) : undefined;
    const view = collectionApproach(creep,demand);
    return view && validSource(request.source,view.position,options.service) ? view.route : undefined;
  }
  function collectionApproach(creep: Creep,demand: RemoteTransportDemand): CollectionApproach | undefined {
    const current = immediateCollection;
    if (!current || current.actor !== creep.id || current.tick !== Game.time || !sameCollectionDemand(current.demand,demand)) return approach(creep,demand);
    return options.guard() ? current.view : undefined;
  }
  function withCollectionApproach<T>(creep: Creep,demand: RemoteTransportDemand,view: CollectionApproach,execute: () => T): T {
    const previous = immediateCollection;
    immediateCollection = { actor: creep.id,tick: Game.time,demand,view };
    try { return execute(); } finally { immediateCollection = previous; }
  }
  return { current,owns,authority,matchesCurrentTrip,approach,source,sinks,route,travel,withCollectionApproach,owner: (demand: RemoteTransportDemand) => remoteTransportOwner(demand,binding.owner) };
}
function neutral(controller: { owner: string | null; reservation: { username: string } | null } | null | undefined, username: string): boolean {
  return !controller?.owner && (!controller?.reservation || controller.reservation.username === username);
}

function validSource(id: string, source: { room: string; x: number; y: number }, service?: RemoteTransportService): boolean {
  const target = Game.getObjectById(id as Id<RemoteTransportSource>);
  return !!target && eligibleTransportSource(target,source) && selectedTransportSource(target,service);
}

function sameCollectionDemand(a: RemoteTransportDemand,b: RemoteTransportDemand): boolean {
  return a.id === b.id && a.assignment === b.assignment && a.generation === b.generation
    && a.home === b.home && a.room === b.room && a.source === b.source;
}
