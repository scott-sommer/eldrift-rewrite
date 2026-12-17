import { configurationFor } from '../../config/provider';
import { resolveConfig } from '../../config/resolve';
import { operatorSchema } from '../../features/operator/state';
import { peekState } from '../../persistence/versioned-state';
import type { StatePort } from '../../persistence/versioned-state';
import { routeIntel } from '../native-power-bank-route';
import { nativeKnownSafeCorridor } from '../remotes/native-route';
import { nativeRemoteTraversal } from '../remotes/management/policy';

export function powerReturnRoute(state: StatePort,home: Room,origin: string,retreat: boolean) {
  return powerCorridor(state,home,origin,home.name,retreat);
}

export function powerCorridor(state: StatePort,home: Room,origin: string,target: string,retreat = false) {
  if (origin === target && target === home.name) return { version: 'power-home-return',maximumRooms: 1,allowedRooms: [home.name],blockedRooms: [],costs: {} };
  const settings = peekState(state,'operator/config',operatorSchema) ?? {};
  const config = resolveConfig(configurationFor(settings,home.name),Game.time).values;
  const deadline = Math.min(Game.cpu.tickLimit,Game.cpu.getUsed()+config.remoteCpuBudget);
  return nativeKnownSafeCorridor(routeIntel(state),origin,target,nativeRemoteTraversal(home,config),
    config.remoteMaximumRouteRooms,retreat,() => Game.cpu.getUsed() < deadline);
}
