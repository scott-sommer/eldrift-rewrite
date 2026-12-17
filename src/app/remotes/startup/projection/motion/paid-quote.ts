import type { StartupHomeFacts } from '../../facts-model';
import type { ObserveStartupRoute } from '../../travel/model';
import type { StartupWorkforceObservation } from '../../worker-facts';
import type { CompleteStartupTravel } from '../../../../../features/remotes/startup/selection-model';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createNativeStartupTravel } from '../../travel/native';
import { nativeRemoteTraversalFor } from '../../../management/policy';
import type { PaidHomeGroup } from '../../home-observation/model';
import type { RuntimeConfig } from '../../../../../config/model';
import type { Envelope,StatePort } from '../../../../../persistence/versioned-state';
import type { StartupStructures } from '../../model';

/** Reobserve an approved peer at the new proposal epoch using disposable travel state. */
export function observePaidMotionQuote(state: StatePort,group: PaidHomeGroup,config: Readonly<RuntimeConfig>,structures: StartupStructures,guard: () => boolean = () => true,snapshots = createMatrixSnapshots(),approvedGeometry?: CompleteStartupTravel,workforce?: StartupWorkforceObservation,observeRoute?: ObserveStartupRoute,homeFacts?: StartupHomeFacts) {
  const { plan } = group,username = Game.rooms[plan.home]?.controller?.owner?.username;
  if (!username || !guard()) return { status: 'deferred' as const,reason: 'paid-travel-admission' };
  const detached = new Map<string,Envelope>();
  const travelState: StatePort = { read: key => detached.get(key) ?? state.read(key),write: (key,value) => { detached.set(key,value); } };
  const travel = createNativeStartupTravel(travelState,structures,
    { maximumRooms: config.remoteMaximumRouteRooms,maximumOps: config.remoteMaximumPathOps },snapshots,{ workforce,observeRoute,homeFacts,disposable: true });
  return travel({ target: { home: plan.home,room: plan.room,source: plan.source,station: plan.station,endpoint: plan.endpoint.id,username,tick: Game.time },
    spawn: plan.spawn.id,exit: plan.spawn.exit,collection: plan.collection,deposit: plan.endpoint.deposit,miner: plan.miner,courier: plan.courier,
    traversal: nativeRemoteTraversalFor(username,config) },5,guard,approvedGeometry);
}
