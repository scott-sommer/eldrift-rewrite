import { exploreRooms } from '../../capabilities/intel/exploration';
import type { RoomGraphPorts } from '../../capabilities/intel/room-graph';
import type { EffectiveConfig, RuntimeConfig } from '../../config/model';
import { compareExpansionCandidates, scoreExpansionCandidate } from '../../features/expansion/candidates';
import type { ExpansionCandidate } from '../../features/expansion/candidates';
import type { RoomSummary } from '../../features/intel/model';
import { createIntelStore } from '../../features/intel/store';
import { createIntelTraversal } from '../../features/intel/traversal';
import { createExpansionRequests } from '../../features/operator/expansion-requests';
import type { StatePort } from '../../persistence/versioned-state';
import { nativeScoutIntelPorts, nativeScoutPolicy } from '../native-scout-policy';
import type { EmpireFeature } from '../runtime-model';
import { availableGcl, targetAvailable } from './controller';

interface Search {
  state: StatePort;
  home: Room;
  owned: readonly Room[];
  config: Readonly<RuntimeConfig>;
}

export function createAutomaticExpansion(state: StatePort): EmpireFeature {
  const requests = createExpansionRequests(state);
  return { id: 'automatic-expansion',scope: 'empire',urgency: 'background',interval: 1,run({ rooms }) {
    if (Game.time % 50 !== 15 || ![...rooms.values()].some(item => item.values.expansionAutomaticEnabled)) return;
    if (availableGcl() <= 0 || requests.read().length || Object.keys(Game.flags).some(name => /^(CreateRoom|NewSpawn):/.test(name))) return;
    const request = rankCandidates(state,rooms).map(candidate => ({
      home: candidate.home,target: candidate.room,...candidate.controller,automatic: true,override: false,
    })).find(targetAvailable);
    if (request) requests.add(request);
  } };
}

function rankCandidates(state: StatePort,rooms: ReadonlyMap<string,EffectiveConfig>) {
  const owned = Object.values(Game.rooms).filter(room => room.controller?.my).sort((a,b) => a.name.localeCompare(b.name));
  const ranked: ExpansionCandidate[] = [];
  for (const home of owned) {
    const config = rooms.get(home.name)?.values;
    if (config?.expansionAutomaticEnabled && sponsorReady(home)) ranked.push(...search({ state,home,owned,config }));
  }
  return ranked.sort(compareExpansionCandidates);
}

function sponsorReady(room: Room) {
  const controller = room.controller!;
  const mature = controller.level >= 5 || controller.level === 3 && controller.progressTotal > 0
    && controller.progress/controller.progressTotal >= 0.5;
  return mature && room.energyCapacityAvailable >= 800
    && Object.values(Game.spawns).some(spawn => spawn.my && spawn.room.name === room.name);
}

function search(input: Search): ExpansionCandidate[] {
  const { state,home,config } = input;
  const username = home.controller!.owner!.username;
  const deadline = Math.min(Game.cpu.getUsed()+config.expansionSearchCpuBudget,Game.cpu.tickLimit*config.backgroundCpuFraction);
  const guard = () => Game.cpu.getUsed() < deadline;
  const ports = nativeScoutIntelPorts(state);
  const policy = { ...nativeScoutPolicy(state,home.name,username,config),allowKeeper: false,maximumRooms: config.expansionSearchRooms };
  const traversal = createIntelTraversal(ports,policy,Game.time,guard);
  const graph = { exits: ports.exits,allows: traversal.allows };
  const budget = { depth: config.expansionSearchDepth,rooms: config.expansionSearchRooms,reads: config.expansionSearchRooms };
  const discovered = exploreRooms(home.name,graph,budget,guard);
  if (discovered.incomplete === 'admission') return [];
  const scout = createIntelStore(state);
  const fresh = (room: string) => {
    const intel = scout.peek(room,Game.time,config.intelMaximumAge);
    return intel.freshness === 'fresh' ? intel.record.summary : null;
  };
  return collectCandidates(input,discovered.rooms,graph,fresh,guard,username);
}

function collectCandidates(input: Search,rooms: { room: string; depth: number }[],graph: RoomGraphPorts,
  fresh: (room: string) => RoomSummary | null,guard: () => boolean,username: string) {
  const owned = input.owned.filter(room => room.name !== input.home.name);
  const gaps = spacing(owned,graph,input.config.expansionSearchRooms,guard);
  const ranked: ExpansionCandidate[] = [];
  for (const location of rooms) {
    if (!guard()) return [];
    const summary = fresh(location.room);
    if (!summary) continue;
    const nearby = nearbyEnergy(summary,fresh,username);
    const candidate = scoreExpansionCandidate({ home: input.home.name,summary,username,distance: location.depth,...nearby,
      ownedGap: nearestGap(location.room,owned,gaps) });
    if (candidate) ranked.push(candidate);
  }
  return ranked;
}

function spacing(owned: readonly Room[],graph: RoomGraphPorts,limit: number,guard: () => boolean) {
  const gaps = new Map<string,number>();
  for (const home of owned) {
    if (!guard()) break;
    const nearby = exploreRooms(home.name,graph,{ depth: 6,reads: limit,rooms: limit },guard);
    for (const item of nearby.rooms) gaps.set(item.room,Math.min(gaps.get(item.room) ?? Infinity,item.depth));
  }
  return gaps;
}

function nearestGap(room: string,owned: readonly Room[],gaps: ReadonlyMap<string,number>) {
  if (gaps.has(room)) return gaps.get(room);
  const distance = Math.min(...owned.map(home => Game.map.getRoomLinearDistance(room,home.name)));
  return Number.isFinite(distance) ? distance : undefined;
}

function nearbyEnergy(summary: RoomSummary,fresh: (room: string) => RoomSummary | null,username: string) {
  let nearbySources = 0,keeperNeighbors = 0,keeperSources = 0;
  for (const exit of summary.exits) {
    const neighbor = fresh(exit.room);
    if (!neighbor || neighbor.status !== 'normal') continue;
    if (neighbor.keeper) { keeperNeighbors++; keeperSources += neighbor.sources.length; continue; }
    const controller = neighbor.controller;
    if (controller && !controller.owner && (!controller.reservation || controller.reservation.username === username)) {
      nearbySources += neighbor.sources.length;
    }
  }
  return { nearbySources,keeperNeighbors,keeperSources };
}
