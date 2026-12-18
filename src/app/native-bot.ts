import { createNativeCreepRecordRetirement } from './native-creep-record-retirement';
import { createNativeMissions } from './missions/runtime';
import { createLegacyBoxFormation } from './formation/legacy-box';
import { createNativeControllerPressure } from './controller-pressure/runtime';
import { createNativeMarkerHauling } from './operator-hauling/marker-runtime';
import { createNativeMarkedDismantling } from './defense/dismantle-runtime';
import { createNativeSigning } from './signing/runtime';
import { createNativePatrols } from './defense/patrol-runtime';
import { createNativeHomeDefense } from './defense/home-runtime';
import { createNativeRemoteDefense } from './defense/remote-runtime';
import { createNativeTowerDefense } from './native-tower-defense';
import { createNativeSafeMode } from './native-safe-mode';
import { createAutomaticExpansion } from './expansion/automatic';
import { expansionConfig, withExpansionConfig } from './expansion/bootstrap-config';
import { createNativeExpansionClaims } from './expansion/claim-runtime';
import { createNativeBuildFlags } from './native-build-flags';
import { createNativeMarket } from './native-market';
import { createNativeTerminalSends } from './native-terminal-sends';
import { admitKeeperSpawn,createNativeKeeperRecruitment } from './keepers/recruitment-runtime';
import { createNativeKeeperExtraction } from './keepers/extraction-runtime';
import { createNativeKeeperPatrols } from './keepers/runtime';
import { createNativeNukerSupply } from './native-nuker-supply';
import { createNativePowerProcessing } from './native-power-processing';
import { createAutomaticPowerExpeditions } from './expeditions/automatic';
import { admitPowerSpawn, createNativePowerRecruitment } from './expeditions/recruitment-runtime';
import { createNativePowerExpeditions } from './expeditions/runtime';
import { createRefillCalendarHandoff } from './remotes/startup/household/refill-calendar-handoff';
import type { RemoteServiceMovementFactory } from './remotes/service-movement';
import { createJointServiceRoutes } from './remotes/startup/route-control/joint-service';
import { createNativeEconomicStartup } from './remotes/startup/economic/native';
import { createNativeRemoteServicePorts } from './remotes/service-ports';
import { createNativeLaborBirthAdmission } from './native-labor/birth-admission';
import { nativeWorkerSettings } from './native-worker-settings';
import { withLaborReceiptRetirement } from './native-labor/receipt';
import { createNativeStartupEnergyAdmission } from './remotes/startup/energy-admission';
import type { explicitSpawnEnergyPolicy } from '../adapters/screeps/spawn-energy';
import { createNativeEmpireProduction } from './native-empire-production';
import { createNativeBoostLabRoles } from './native-boost-lab-roles';
import { createNativeBoosts } from './native-boosts';
import { createNativeLabs } from './native-labs';
import { observeTransfer } from '../adapters/screeps/transfer-observation';
import { settleHaulingTask } from './settle-hauling-task';
import type { RemoteFleetBirthPolicy, RemoteStartupProbe } from './remotes/startup/model';
import { createNativeRemoteStartup } from './remotes/startup/native';
import { createNativeRemoteReachabilityFeature } from './remotes/reachability/feature';
import { admitReachableRemoteSpawn } from './remotes/reachability/policy';
import { createNativeRemoteCapacityFeature } from './remotes/capacity/feature';
import { createNativeSpawnLoadObserver } from './remotes/capacity/observer';
import { admitReservationSpawn } from './remotes/reservation/population/admission';
import { createNativeReservationWorkers, reservationDefinitions } from './remotes/reservation/population/native';
import { admitRemoteWorkforceSpawn } from './remotes/workforce-admission';
import { admitRemoteConstructionSpawn } from './remotes/infrastructure/population/admission';
import { createNativeRemoteConstructionWorkers, remoteConstructionDefinitions } from './remotes/infrastructure/population/native';
import { createNativeRemoteInfrastructureFeature } from './remotes/infrastructure/feature';
import { createConstructionReservationLedger } from './native-construction';
import { createNativeRemoteWorkers, remoteFleetDefinitions } from './remotes/fleet/native';
import { createNativeVassalDefense } from './remotes/management/vassal-defense';
import { createNativeRemoteManagementFeature } from './remotes/management/feature';
import { createNativeObservers } from './native-observers';
import { createNativeScouts } from './native-scouts';
import { withScoutRetirement } from './scout-retirement';
import { createNativeIntelFeature } from './native-intel';
import { createNativeConstructionFeature } from './native-construction';
import { createNativePlanningFeature } from './native-planning';
import { createNativeSupplyRecovery } from './native-supply-recovery';
import { createNativeUpgradeSupply } from './native-upgrade-supply';
import { createNativeUpgradeLifecycle } from './native-upgrade-lifecycle';
import { createNativeUpgradeParking } from './native-upgrade-parking';
import { createNativeUpgradeMaster } from './native-upgrade-master';
import { createNativeUpgradeFleet } from './native-upgrade-fleet';
import { createNativeUpgradeRoom } from './native-upgrade-room';
import { createNativeSupportFeature } from './native-support';
import { resolveConfig } from '../config/resolve';
import { createNativeRecovery } from './native-recovery';
import { createNativeWorkFeature } from './native-work';
import { createLogisticsRetirement } from './logistics-retirement';
import { createNativeLogisticsFeature } from './native-logistics';
import { createNativeDispatch } from './native-dispatch';
import { createNativeMiner } from '../adapters/screeps/mining';
import { createNativeMiningFeature } from './native-mining';
import { createCreepMaintenance } from './creep-maintenance';
import { ownedCreepRoster } from '../adapters/screeps/unit-roster';
import { createTickAdmission } from './tick-admission';
import { createMigrationGate } from './migration-gate';
import { createGameLoop } from './game-loop';
import { createPersistentConfiguration } from './persistent-configuration';
import { createGamePorts } from '../adapters/screeps/runtime';
import { createMemoryPort } from '../adapters/screeps/memory';

type NativeMovement = ReturnType<typeof createNativeDispatch>['movement'];
export interface NativeBotOptions {
  observeMovementPath?: Parameters<NativeMovement['watchPath']>[0];
  observeRemoteActorSlice?: Parameters<typeof createNativeRemoteWorkers>[7];
  observeMovement?: (batch: NonNullable<ReturnType<NativeMovement['observedTraffic']>>, submitted: NativeMovement['submittedTraffic']) => void; remoteServiceMovement?: RemoteServiceMovementFactory; remoteBirths?: RemoteFleetBirthPolicy; remoteStartupProbe?: RemoteStartupProbe; observeJointRoute?: Parameters<typeof createJointServiceRoutes>[3]; spawnEnergyPolicy?: typeof explicitSpawnEnergyPolicy }
/** One composition root; injected planning policy shares ordinary recruitment and final dispatch. */
export function createNativeBot(options: NativeBotOptions = {}) {
  const constructionLedger = createConstructionReservationLedger();
  const ports = createGamePorts();
  const state = createMemoryPort(() => Memory);
  const expansion = createNativeExpansionClaims(state,() => dispatch);
  const remoteDefense = createNativeRemoteDefense(state,() => dispatch);
  const homeDefense = createNativeHomeDefense(state,() => dispatch);
  const patrols = createNativePatrols(state,() => dispatch);
  const markedHauling = createNativeMarkerHauling(state,() => dispatch);
  const dismantling = createNativeMarkedDismantling(state,() => dispatch);
  const controllerPressure = createNativeControllerPressure(state,() => dispatch);
  const signing = createNativeSigning(state,() => dispatch);
  const physicalEnergy = createNativeStartupEnergyAdmission(state);
  const missions = createNativeMissions(state,() => dispatch);
  const operatorAuthorities = [missions,controllerPressure,markedHauling,dismantling,signing,patrols,homeDefense,remoteDefense,expansion];
  const admitClaimAndExpeditionSpawn = (request: Parameters<typeof admitPowerSpawn>[1]): boolean =>
    operatorAuthorities.every(authority => authority.admit(request)) && admitKeeperSpawn(state,request,dispatch) && admitPowerSpawn(state,request,dispatch);
  const dispatch: ReturnType<typeof createNativeDispatch> = createNativeDispatch(state,request => admitClaimAndExpeditionSpawn(request) && admitLaborBirth(request) && startup.admit(request) && admitReachableRemoteSpawn(state,request) && remoteWorkers.admit(request) && admitRemoteConstructionSpawn(state,request,runtimeConfig) && admitReservationSpawn(state,request,runtimeConfig) && admitRemoteWorkforceSpawn(state,request,runtimeConfig),(spawn,request,pending) => options.spawnEnergyPolicy || request.admission?.kind === 'household-labor'
    ? physicalEnergy(spawn,request,pending) : undefined,() => observeServicePorts(),!!options.spawnEnergyPolicy);
  if (options.observeMovementPath) dispatch.movement.watchPath(options.observeMovementPath);
  const keeperExtraction = createNativeKeeperExtraction(state,dispatch);
  const keeperRecruitment = createNativeKeeperRecruitment(state,dispatch);
  const keeperPatrols = createNativeKeeperPatrols(state,dispatch);
  const powerRecruitment = createNativePowerRecruitment(state,dispatch);
  const powerExpeditions = createNativePowerExpeditions(state,dispatch);
  const recovery = createNativeRecovery(state);
  const configuration = createPersistentConfiguration(state, () => ports.clock().tick);
  const expansionPlanningConfig = (room: string) => expansionConfig(resolveConfig(configuration(room), Game.time),expansion.bootstrapping(room)).values;
  const runtimeConfig = (room?: string) => resolveConfig(configuration(room), Game.time).values;
  const jointRoutes = createJointServiceRoutes(state,dispatch.movement,runtimeConfig,options.observeJointRoute);
  const serviceMovement = options.remoteServiceMovement?.(state,dispatch.movement,runtimeConfig) ?? jointRoutes;
  const boosts = createNativeBoosts(state,dispatch,runtimeConfig,ports);
  const startup = createNativeRemoteStartup(state,dispatch.structures,runtimeConfig);
  const observeSpawnLoad = createNativeSpawnLoadObserver(state,dispatch.structures,runtimeConfig,ports.reportFailure);
  const scouts = createNativeScouts(state,dispatch,runtimeConfig,ports);
  const support = createNativeSupportFeature(state, dispatch, runtimeConfig, recovery);
  const upgradeFleet = createNativeUpgradeFleet(state, dispatch, runtimeConfig);
  const recovering = (room: Room, config: Parameters<typeof recovery>[1]) => recovery(room, config).active;
  const mining = createNativeMiningFeature(state, {
    mine: createNativeMiner(dispatch.arbiter, dispatch.movement), activate: dispatch.activate, recovering,
  });
  const refillCalendar = createRefillCalendarHandoff();
  const logistics = createNativeLogisticsFeature(state, dispatch, recovering,refillCalendar.publish);
  const upgradeMaster = createNativeUpgradeMaster(state, dispatch, recovering);
  const workers = createNativeWorkFeature(state, dispatch, { ...mining.definitions, ...logistics.definitions },
    recovering);
  const taskDefinitions = { ...mining.definitions,...logistics.definitions,...workers.definitions,...remoteFleetDefinitions,...remoteConstructionDefinitions,...reservationDefinitions };
  const observeServicePorts = createNativeRemoteServicePorts(state,taskDefinitions);
  const admitLaborBirth = createNativeLaborBirthAdmission(state,(home,owner) => {
    const policy = nativeWorkerSettings(owner,home,runtimeConfig(home));
    return !!policy?.workersEnabled && policy.workerSpawningEnabled;
  },taskDefinitions);
  const remoteWorkers = createNativeRemoteWorkers(state,dispatch,runtimeConfig,taskDefinitions,startup.permit,options.remoteBirths ?? createNativeEconomicStartup(state,dispatch.structures,options.remoteStartupProbe,jointRoutes.publish,dispatch.movement,options.remoteServiceMovement ? undefined : jointRoutes.approvedOpening,refillCalendar.read),serviceMovement,options.observeRemoteActorSlice);
  const constructionWorkers = createNativeRemoteConstructionWorkers(state,dispatch,runtimeConfig,taskDefinitions,startup.permit);
  const reservationWorkers = createNativeReservationWorkers(state,dispatch,runtimeConfig,taskDefinitions,startup.permit);
  const maintainCreeps = createCreepMaintenance(state, ownedCreepRoster, taskDefinitions, withScoutRetirement(state, createLogisticsRetirement(state), () => Game.time), withLaborReceiptRetirement(unit => settleHaulingTask(state,taskDefinitions,unit,observeTransfer)),createNativeCreepRecordRetirement(state));
  const admitTick = createTickAdmission(state,createMigrationGate(state,[],ports),() => ports.clock().tick,maintainCreeps);
  const buildFlags = createNativeBuildFlags(state);
  const beforeTick = boosts.before(() => { if (!admitTick()) return false; keeperPatrols.claim(); keeperRecruitment.claim(); keeperExtraction.claim(); powerRecruitment.claim(); powerExpeditions.claim(); serviceMovement?.before?.(); dispatch.prepare(); return true; });
  // Gameplay registration is separate from configuration-controlled activation.
  return createGameLoop([createNativeVassalDefense(state), remoteDefense.feature, homeDefense.feature, patrols.feature, createLegacyBoxFormation(() => dispatch), missions.feature, signing.feature, controllerPressure.feature, dismantling.feature, markedHauling.feature, createNativeSafeMode(dispatch), createNativeTowerDefense(dispatch), expansion.feature, createAutomaticExpansion(state), keeperPatrols.feature, keeperRecruitment.feature, keeperExtraction.feature, createNativePowerProcessing(state,dispatch.structures), createNativeNukerSupply(state), createNativeTerminalSends(state,dispatch.structures), createNativeMarket(state,dispatch.structures), powerRecruitment.feature, powerExpeditions.feature, createAutomaticPowerExpeditions(state), createNativeBoostLabRoles(state), createNativeLabs(state,dispatch.structures,createNativeEmpireProduction(state,runtimeConfig)), createNativeRemoteReachabilityFeature(state,dispatch), createNativeRemoteCapacityFeature(state), scouts.feature, scouts.demand, createNativeObservers(state, dispatch.structures, ports), createNativeIntelFeature(state, ports), mining.feature, logistics.feature, workers.loss, workers.feature, support.feature, upgradeMaster.feature, createNativeUpgradeLifecycle(state, dispatch, runtimeConfig), createNativeUpgradeParking(state, dispatch, upgradeMaster.definitions), upgradeFleet, createNativeSupplyRecovery(state, dispatch, runtimeConfig), createNativeUpgradeSupply(state, dispatch, runtimeConfig), createNativeUpgradeRoom(state, dispatch), withExpansionConfig(createNativePlanningFeature(state, expansionPlanningConfig),expansion.bootstrapping), withExpansionConfig(createNativeConstructionFeature(state,constructionLedger),expansion.bootstrapping), createNativeRemoteInfrastructureFeature(state,constructionLedger), createNativeRemoteManagementFeature(state,remoteWorkers.publish), remoteWorkers.recruitment, remoteWorkers.actors, constructionWorkers.recruitment, constructionWorkers.actors, reservationWorkers.recruitment, reservationWorkers.actors], {
    ...ports,
    config: configuration,
  }, beforeTick, () => { dispatch.flush();
    if (options.observeMovement) {
      const batch = dispatch.movement.observedTraffic();
      if (batch) options.observeMovement(batch,dispatch.movement.submittedTraffic);
    }
    observeSpawnLoad();
    if (Game.time % 50 === 47) buildFlags(() => ports.usedCpu() < ports.clock().tickLimit * 0.5);
  });

}
