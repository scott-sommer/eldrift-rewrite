import type { RuntimeConfig } from '../../config/model';
import { classifyIntelRoom } from '../../features/intel/classification';
import { keeperOwner } from '../../features/expeditions/keeper-patrol';
import type { StatePort } from '../../persistence/versioned-state';
import { routeIntel } from '../native-power-bank-route';
import { nativeKnownSafeCorridor } from '../remotes/native-route';
import { nativeRemoteTraversal } from '../remotes/management/policy';

export function keeperCorridor(state: StatePort,home: Room,origin: string,destination: string,target: string,config: Readonly<RuntimeConfig>,retreat = false) {
  const ports = routeIntel(state);
  const deadline = Math.min(Game.cpu.tickLimit,Game.cpu.getUsed()+config.remoteCpuBudget);
  const guard = () => Game.cpu.getUsed() < deadline;
  const policy = nativeRemoteTraversal(home,config);
  const status = (room: string) => room !== target && classifyIntelRoom(room).keeper ? 'closed' as const : ports.status(room);
  return nativeKnownSafeCorridor({ ...ports,status },origin,destination,
    { ...policy,allowKeeper: true,allies: [...policy.allies,keeperOwner] },config.remoteMaximumRouteRooms,retreat,guard);
}
