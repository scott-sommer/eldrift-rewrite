import { forecastIncumbentRefillCalendar } from '../household/incumbent-refill-calendar';
import { bodyCost } from '../../../../capabilities/spawning/body';
import type { ReadRefillCalendar } from '../household/refill-calendar-handoff';
import type { StartupWorkforceObservation } from '../worker-facts';
import { observeStartupHomeRoster } from '../projection/home-roster';
import { createPaidHomeProjection } from './paid-projection';
import { createNativeStartupGeometry } from '../native-geometry';
import { createNativeStartupTravel } from '../travel/native';
import { createNativeStartupProjection } from '../projection/native';
import type { NativeStartupProjectionOptions } from '../projection/model';
import { defaultMiningRepairPolicy } from '../../../../capabilities/mining/repair-policy';
import { nativeRemoteTraversalFor } from '../../management/policy';
import { createNativeStartupExecutionBinding } from '../execution-binding';
import { createStartupSelections } from '../../../../features/remotes/startup/selection-store';
import { proposeEconomicBirths } from './proposals';
import { startupEconomicPolicy } from './policy';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { RemoteFleetProfile } from '../../../../features/remotes/fleet/model';
import type { RuntimeConfig } from '../../../../config/model';
import type { StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';
import type { PaidMotionApproval,RemoteStartupProposalObservation,StartupStructures,RemoteStartupProbe } from '../model';
/** Observe and freeze a future cohort; no queue publication or spending authority. */
export function prepareEconomicProposal(state: StatePort, structures: StartupStructures, profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>, guard: () => boolean, trace: RemoteStartupProbe,stageJoint?: (query: StartupPlanningQuery,observation: RemoteStartupProposalObservation) => void,readRefill?: ReadRefillCalendar) {
  trace(profile,'geometry:enter');
  const plan = createNativeStartupGeometry(state)(profile); trace(profile,plan ? 'geometry:ready' : 'geometry:missing');
  if (!plan || !guard()) return undefined;
  const username = Game.rooms[profile.home]?.controller?.owner?.username; if (!username) return undefined;
  const quote = createNativeStartupTravel(state,structures,{ maximumRooms: config.remoteMaximumRouteRooms,maximumOps: config.remoteMaximumPathOps })({ target: { home: plan.home,room: plan.room,source: plan.source,station: plan.station,endpoint: plan.endpoint.id,username,tick: Game.time },spawn: plan.spawn.id,exit: plan.spawn.exit,collection: plan.collection,deposit: plan.endpoint.deposit,miner: plan.miner,courier: plan.courier,traversal: nativeRemoteTraversalFor(username,config) },5,guard);
  trace(profile,quote.status === 'complete' ? 'travel:ready' : 'travel:'+quote.reason);
  if (quote.status !== 'complete' || !quote.facts.authority) return undefined;
  const births = proposeEconomicBirths(state,quote,config); if (!births.length) return undefined;
  const options: NativeStartupProjectionOptions = { horizon: config.remoteStartupHorizon,protectedEnergy: config.remoteStartupEnergyReserve,births,incumbentMinimumBatch: config.remoteMinimumBatch,unaffordable: 'skip',repairPolicy: defaultMiningRepairPolicy,refills: [],householdFlows: [],sinkChanges: [] };
  if (!guard()) return undefined;
  const roster = observeStartupHomeRoster(state,quote.plan.home);
  const cost = births.reduce((total,birth) => total+bodyCost(birth.request.body),0);
  const spawnStock = Math.min(quote.facts.stock.availableSpawnEnergy,quote.facts.stock.availableEnergy);
  const queuedCalendar = readRefill?.(quote,options,roster.queued);
  const incumbent = !queuedCalendar && cost > spawnStock && !roster.queued.length && config.remoteStartupJointForecast && config.remoteStartupIncumbentRefill
    ? forecastIncumbentRefillCalendar(state,quote,options,config,guard) : undefined;
  if (incumbent?.status === 'deferred') trace(profile,'household:incumbent:'+incumbent.reason);
  const household = queuedCalendar ?? (incumbent?.status === 'ready' ? incumbent.calendar : undefined);
  if (household) options.household = household;
  if (!household && cost > spawnStock) {
    trace(profile,'projection:unfunded-spawn-stock:'+cost+':'+spawnStock);
    return undefined;
  }
  const paidApprovals: PaidMotionApproval[] = [];
  let workforce: StartupWorkforceObservation | undefined;
  const paid = createPaidHomeProjection(state,config,{ profiles: roster.profiles,
    approval: approval => paidApprovals.push(approval),workforce: observed => { workforce = observed; } });
  const projected = createNativeStartupProjection(state,paid,undefined,roster)(quote,options,guard);
  trace(profile,projected.status === 'ready' ? 'projection:ready' : 'projection:'+projected.reason);
  if (projected.status !== 'ready') return undefined;
  const binding = createNativeStartupExecutionBinding(state)(quote.plan,quote.rooms,config,startupEconomicPolicy(config)); if (!binding) return undefined;
  const query = { room: profile.room,source: profile.source,generation: profile.generation,binding,observedAt: quote.observedAt,expiresAt: Math.min(quote.facts.authority.expiresAt,quote.observedAt+config.remoteStartupHorizon),tick: Game.time,input: projected.input };
  if (query.observedAt+config.remoteStartupPlanningLead >= query.expiresAt) return undefined;
  const selections = createStartupSelections(state,profile.home);
  if (!selections.publish(selections.read().revision,Game.time,{ generation: profile.generation,binding,expiresAt: query.expiresAt,quote })) return undefined;
  const observation = { quote,options,input: projected.input,paidApprovals,roster,...(workforce ? { workforce } : {}) };
  stageJoint?.(query,observation);
  trace(profile,'proposal:selected',observation);
  return query;
}
