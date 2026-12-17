import { createVassalStore,sponsoredCandidateRooms } from '../../../features/operator/vassals';
import type { Vassal } from '../../../features/operator/vassals';
import type { RuntimeConfig } from '../../../config/model';
import { createManualReservationStore } from '../../../features/operator/manual-reservations';
import type { ManualReservation } from '../../../features/operator/manual-reservations';
import type { ManualMine } from '../../../features/operator/manual-mines';
import { createNativeRemoteFlags } from '../../native-remote-flags';
import { createManualMineStore } from '../../../features/operator/manual-mines';
import { limitRemoteSources } from '../capacity/feature';
import { createNativeReservationCandidates } from '../reservation/candidates';
import type { RemoteManagementRequest } from '../../../features/remotes/management/model';
import type { RemoteAssignment } from '../../../features/remotes/assignment-model';
import type { RemotePortfolio } from '../../../features/remotes/portfolio-model';
import type { StatePort } from '../../../persistence/versioned-state';
import type { RoomFeature, FeatureContext } from '../../runtime-model';
import { advanceNativeRemoteDiscovery } from '../discovery/native';
import { nativeRemoteManagementPolicy, nativeRemoteTraversal } from './policy';
import { createNativeRemoteManagement } from './native';
/** Default-off registration performs no native/state reads; discovery and lease management share one caller CPU deadline. */
export function createNativeRemoteManagementFeature(state: StatePort, committed: (request: RemoteManagementRequest, result: { assignments: RemoteAssignment[]; portfolio: RemotePortfolio }) => void = () => {}): RoomFeature {
  const flags = createNativeRemoteFlags(state), manual = createManualMineStore(state);
  const vassals = createVassalStore(state);
  const reservations = createManualReservationStore(state);
  const reservationCandidates = createNativeReservationCandidates(state);
  return { id: 'remote-management',scope: 'owned',urgency: 'background',interval: 1,run(context) {
    const config = context.config.values;
    if (!enabled(context)) return;
    const home = Game.rooms[context.room.name];
    if (!home?.controller?.my || home.controller.level < config.remoteMinimumRcl) return;
    const deadline = Math.min(Game.cpu.getUsed()+config.remoteCpuBudget,Game.cpu.tickLimit*config.backgroundCpuFraction);
    const guard = () => Game.cpu.getUsed() < deadline;
    if (!guard()) return;
    if (config.remoteLegacyFlagsEnabled) processOperatorFlags(flags,home.name,config);
    const discovered = advanceNativeRemoteDiscovery(state,home.name,nativeRemoteTraversal(home,config),
      { depth: config.remoteDepth,maximumRooms: config.remoteDiscoveryRooms,refreshInterval: config.remoteDiscoveryRefresh },config.remoteDiscoveryReads,guard);
    const policy = managementPolicy(home,discovered,config,manual.read(),reservations.read(),vassals.read());
    if (!policy || !guard()) return;
    const request = { home: home.name,tick: Game.time,policy: limitRemoteSources(state,home,reservationCandidates(home,policy,config,guard),config) };
    const result = createNativeRemoteManagement(state,{ maximumRooms: config.remoteMaximumRouteRooms,maximumOps: config.remoteMaximumPathOps })
      .advance(request,{ rooms: config.remoteScanRooms,sources: config.remoteScanSources },guard);
    if (result.status === 'applied') committed(request,result);
  } };
}

function enabled(context: FeatureContext): boolean { return context.config.values.remoteManagementEnabled && context.room.owned; }

function processOperatorFlags(flags: ReturnType<typeof createNativeRemoteFlags>,home: string,config: Readonly<RuntimeConfig>) {
  flags.processMiningFlags(home,config);
  flags.processReserveFlags(home,config);
}

function managementPolicy(home: Room,discovered: ReturnType<typeof advanceNativeRemoteDiscovery>,config: Readonly<RuntimeConfig>,manual: readonly ManualMine[],reservations: readonly ManualReservation[],vassals: readonly Vassal[]) {
  const selected = manual.filter(item => item.home === home.name);
  const requested = reservations.filter(item => item.home === home.name).map(item => item.room);
  const rooms = sponsoredCandidateRooms(home.name,[...selected.map(item => item.room),...requested],discovered.rooms,vassals,Game.time).slice(0,Math.min(64,config.remoteDiscoveryRooms));
  if (discovered.status !== 'complete' && !rooms.length) return;
  const policy = nativeRemoteManagementPolicy(home,rooms,config);
  if (!policy) return;
  for (const candidate of policy.candidates) {
    const sources = selected.filter(item => item.room === candidate.room).map(item => item.source).sort();
    if (sources.length) candidate.manualSources = sources;
    else if (requested.includes(candidate.room) && !discovered.rooms.includes(candidate.room) && !vassals.some(item => item.room === candidate.room && item.home === home.name)) candidate.reservationOnly = true;
  }
  return policy;
}
