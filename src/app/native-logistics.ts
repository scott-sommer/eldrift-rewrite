import type { createRefillCalendarHandoff } from './remotes/startup/household/refill-calendar-handoff';
import { maintainNativeDistributors } from './native-distributor-population';
import { recoverNativeDistributors } from './native-distributor-recovery';
import { releaseBorrowedRemoteTrip } from './release-borrowed-remote-trip';
import { acceptsLocalLogistics } from './native-logistics-admission';
import { maintainNativeScavengers } from './native-scavenger-population';
import { recoveryEconomy } from '../features/recovery/economy-policy';
import type { RuntimeConfig } from '../config/model';
import { settleNativeLinkTransfers } from './native-link-accounting';
import { generateNativeStoreBalance } from './native-store-balance';
import { generateNativeLogisticsRequests } from './native-logistics-requests';
import { generateNativeLinkService } from './native-link-service';
import { runNativeLinks } from './native-links';
import { settleHaulingTask } from './settle-hauling-task';
import { observeTransfer } from '../adapters/screeps/transfer-observation';
import { recoverNativeCargo } from './native-cargo-recovery';
import { createNativeCourierRoutes } from './native-courier-routes';
import { isHaulingOwner } from '../features/logistics/identity';
import { maintainNativeCouriers, cancelHaulingDemand } from './native-courier-population';

import type { StatePort } from '../persistence/versioned-state';
import type { RoomFeature } from './runtime-model';
import type { createNativeDispatch } from './native-dispatch';
import { createNativeHaulingTask } from './native-hauling-task';
import { selectHaulingTask } from './select-hauling-task';
import { createTaskRunner } from './task-runner';
import { observeHauling } from '../adapters/screeps/hauling-observation';
export { haulingOwner } from '../features/logistics/identity';
/** Executes explicit queued work for couriers owned by this room's logistics policy. */
export function createNativeLogisticsFeature(state: StatePort, dispatch: ReturnType<typeof createNativeDispatch>,
  recovering: (room: Room, config: Readonly<RuntimeConfig>) => boolean = () => false,publishRefill?: ReturnType<typeof createRefillCalendarHandoff>['publish']) {
  const definitions = { haul: createNativeHaulingTask(state, dispatch,
    { version: 'owned-logistics', blockedRooms: [], costs: {}, maximumRooms: 4 }) };
  const observeRoutes = createNativeCourierRoutes(state);
  const execute = createTaskRunner(state, definitions, () => Game.time);
  const feature: RoomFeature = {
    id: 'logistics', urgency: 'urgent', interval: 1,
    run({ room: view, config }) {
      const room = Game.rooms[view.name];
      if (!room?.controller?.my) { cancelHaulingDemand(state, view.name); return; }
      const recoveryActive = recovering(room, config.values) && config.values.recoveryEconomyEnabled;
      const policy = recoveryEconomy(config.values, recoveryActive);
      recoverNativeDistributors(state, view.name, recoveryActive);
      const units = Object.values(Game.creeps).filter(creep => !creep.spawning &&
        creep.memory.population?.home === view.name && isHaulingOwner(creep.memory.population.owner, view.name))
        .sort((a, b) => a.name.localeCompare(b.name));

      settleNativeLinkTransfers(state, room);
      if (!policy.logisticsEnabled) {
        for (const creep of units) {
          if (!releaseBorrowedRemoteTrip(state,definitions,creep)) settleHaulingTask(state,definitions,creep,observeTransfer);
        }
        cancelHaulingDemand(state, view.name);
        return;
      }
      dispatch.activate();
      if (policy.linksEnabled) runNativeLinks(state, Game.rooms[view.name]!, dispatch.arbiter, policy);
      generateNativeLinkService(state, room, policy);
      generateNativeStoreBalance(state, room, policy);
      for (const creep of units) {
        if (releaseBorrowedRemoteTrip(state,definitions,creep)) continue;
        settleHaulingTask(state, definitions, creep, observeTransfer);
        recoverNativeCargo(state, definitions, creep, view.name, policy.terminalFreeReserve);
        selectHaulingTask(state, definitions, { home: view.name, name: creep.name, unitId: creep.id,
          tick: Game.time, cargoTotal: creep.store.getUsedCapacity() }, request => observeHauling(creep, request),
        request => acceptsLocalLogistics(request, view.name, recoveryActive, policy.upgradeRoomServiceEnabled, policy.upgradeMasterEnabled));
        execute(creep.name, creep);
      }
      generateNativeLogisticsRequests(state, Game.rooms[view.name]!, units, policy, recoveryActive);
      maintainNativeScavengers(state, room, policy, recoveryActive);
      maintainNativeDistributors(state, room, policy, recoveryActive,publishRefill);
      maintainNativeCouriers(state, Game.rooms[view.name]!, policy, observeRoutes, recoveryActive);
    },
  };
  return { feature, definitions };
}





