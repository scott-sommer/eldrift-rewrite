import type { PlannedMinerMemory } from './pipeline-planned-miner-control';
import { followPlannedCourier,observePlannedCourierTraffic } from './pipeline-planned-courier-control';
import { followPlannedMiner } from './pipeline-planned-miner-control';
import type { ConfiguredPipelineMemory } from './pipeline-configured';
import { projectFrames } from './pipeline-home-frames';
import { observeApprovalTraffic } from './pipeline-approval-traffic';
import { createSharedPlanningProbe } from './pipeline-shared-planning';
import { watchScoutNavigation } from './pipeline-scout-navigation';
import { projectScoutPrefix } from './pipeline-prospective-scout';
import { observeReflectedWithdrawal } from './pipeline-reflected-withdrawal';
import { createOutsideTrafficReplay } from './pipeline-outside-traffic';
import { createSharedRouteWindow,sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';
import type { PaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import type { createMovementService } from '../../src/adapters/screeps/movement-service';
import type { RemoteServiceMovementFactory } from '../../src/app/remotes/service-movement';
import type { PaidCourierContinuationOptions } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import { createNativePaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation';
import { createNativeStartupHomeMotionProjection } from '../../src/app/remotes/startup/projection/motion/home-project';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import { configurationFor } from '../../src/config/provider';
import { resolveConfig } from '../../src/config/resolve';
import { operatorSchema } from '../../src/features/operator/state';
import { peekState } from '../../src/persistence/versioned-state';
import type { StatePort } from '../../src/persistence/versioned-state';
import { pipelinePaidContexts } from './pipeline-paid-contexts';
import { observePaidMotionQuote } from './pipeline-paid-motion-project';
import { nativeProjectionOptions } from './startup-native-projection';

interface SharedMotionMemory extends Memory {
  pipelineSharedMotion?: ReturnType<typeof probeSharedMotion>[];
  pipelineProspectiveScout?: ReturnType<typeof projectScoutPrefix>;
}

type Movement = ReturnType<typeof createMovementService>;
let nativeMovement: Movement | undefined;
let sharedPlanning: ReturnType<typeof createSharedPlanningProbe> | undefined;
let outsideReplay: ReturnType<typeof createOutsideTrafficReplay> | undefined;
let commands: { name: string; destination: Parameters<Movement['move']>[1]['destination']; result: ReturnType<Movement['move']> }[] = [];

export const sharedMotionMovement: RemoteServiceMovementFactory = (state,movement,configuration) => {
  const fixed = createSharedRouteWindow(state,movement,configuration);
  nativeMovement = movement;
  watchScoutNavigation(movement);
  const outside = createOutsideTrafficReplay(state);
  outsideReplay = outside;
  const planning = createSharedPlanningProbe(state);
  sharedPlanning = planning;
  return {
    before: () => {
      commands = [];
      if ((Memory as PlannedMinerMemory).pipelinePlannedMinerHorizon) return;
      observeSharedMotion(state,(unit,destination) => {
        const creep = Game.getObjectById(unit as Id<Creep>);
        return creep ? movement.retainedRoute(creep,destination,0) : undefined;
      },(input,compilations) => {
        fixed.seed(compilations);
        planning.seed(input);
        const dispatch = outside.seed(input,compilations.map(compilation => compilation.unit));
        (Memory as SharedMotionMemory).pipelineProspectiveScout = projectScoutPrefix(state,movement,input,dispatch);
      });
      if (traceTick()) observeReflectedWithdrawal(state,configuration('W0N1'));
      outside.finish();
      fixed.before();
    },
    minerMove: (creep,command) => followPlannedMiner(movement,creep,command) ?? movement.move(creep,command),
    move(creep,command) {
      const result = (Memory as PlannedMinerMemory).pipelinePlannedMinerHorizon
        ? followPlannedCourier(movement,creep,command) ?? movement.move(creep,command) : fixed.move(creep,command);
      if (traceTick() || earlyTraceTick()) commands.push({ name: creep.name,destination: command.destination,result });
      return result;
    },
  };
};

function traceTick(): boolean { return Game.time >= sharedRouteStart && Game.time < sharedRouteStart+sharedRouteFrames; }

function earlyTraceTick(): boolean {
  if ((Memory as ConfiguredPipelineMemory).pipelineConfiguredTraceMode !== true) return false;
  if (Game.time >= 160 && Game.time <= 175) return true;
  return (Memory as PlannedMinerMemory).pipelinePlannedMinerHorizon === true &&
    ((Game.time >= 183 && Game.time <= 195) || (Game.time >= 305 && Game.time <= 340));
}

export function observeSharedTraffic() {
  const batch = nativeMovement?.observedTraffic();
  observeApprovalTraffic(batch);
  observePlannedCourierTraffic(batch);
  const fixedWindow = traceTick();
  if (!fixedWindow && !earlyTraceTick()) return undefined;
  if (fixedWindow) {
    sharedPlanning?.tick();
    if (batch) outsideReplay?.observe(batch);
  }
  if (!batch) return { commands };
  return { commands,accepted: batch.resolution.accepted,denied: batch.resolution.denied,
    outcomes: batch.outcomes.map(result => 'intent' in result ? result : { unit: result.unit,error: String(result.error) }) };
}

type Seed = (input: Parameters<typeof createStartupHomeProject>[0],compilations: readonly PaidCourierContinuation[]) => void;

function observeSharedMotion(state: StatePort,retainedOpening: NonNullable<PaidCourierContinuationOptions['retainedOpening']>,seed: Seed): void {
  if (![sharedRouteStart,200,210].includes(Game.time)) return;
  const readOnly: StatePort = { read: key => state.read(key),write() { throw new Error('Shared motion probe attempted an owner write'); } };
  ((Memory as SharedMotionMemory).pipelineSharedMotion ??= []).push(probeSharedMotion(readOnly,retainedOpening,seed));
}

function probeSharedMotion(state: StatePort,retainedOpening: NonNullable<PaidCourierContinuationOptions['retainedOpening']>,seed: Seed) {
  const config = resolveConfig(configurationFor(peekState(state,'operator/config',operatorSchema) ?? {},'W0N1'),Game.time).values;
  const groups = pipelinePaidContexts(state,config,() => true);
  if (groups?.length !== 2) return deferred('paid-source-roster');
  const compile = createNativePaidCourierContinuation(state),inputs = [];
  for (const group of groups) {
    const quote = observePaidMotionQuote(state,group,config);
    if (quote.status !== 'complete') return deferred('travel:'+quote.reason,group.cohort.source);
    const blocked = groups.filter(other => other.cohort.source !== group.cohort.source).map(other => other.plan.station);
    const paid = [],fresh = [];
    for (const worker of group.cohort.workers.filter(worker => !worker.body.includes('work'))) {
      const opening = compile({ ...group,paid: worker },config,{ blocked,retainedOpening });
      if (opening.status !== 'ready') return deferred(opening.reason,worker.request);
      paid.push(opening.compilation);
      const measured = opening.compilation.retainedOpening
        ? compile({ ...group,paid: worker },config,{ blocked })
        : opening;
      if (measured.status !== 'ready') return deferred('fresh:'+measured.reason,worker.request);
      fresh.push(measured.compilation);
    }
    const horizon = Game.time === sharedRouteStart ? sharedRouteFrames-1 : 17;
    const options = { ...nativeProjectionOptions(quote),horizon,births: [] };
    inputs.push({ quote,options,paid,fresh,blockers: [] });
  }
  const bind = createNativeStartupHomeMotionProjection(state);
  const retained = bind(inputs),fresh = bind(inputs.map(input => ({ ...input,paid: input.fresh })));
  if (retained.status !== 'ready') return deferred(retained.reason);
  if (fresh.status !== 'ready') return deferred('fresh:'+fresh.reason);
  if (Game.time === sharedRouteStart) seed(retained.input,inputs.flatMap(input => input.paid));
  return {
    status: 'ready' as const,tick: Game.time,retained: runProjection(retained.input),fresh: runProjection(fresh.input),
    observedStock: inputs.map(input => ({ source: input.quote.plan.source,station: input.quote.facts.station.facts })),
    paid: inputs.flatMap(input => input.paid.map(item => ({ name: item.initial.id,source: item.source,energy: item.initial.energy,reflectedEffect: item.basis.reflectedEffect,retainedOpening: item.retainedOpening === true }))),
  };
}

function runProjection(input: Parameters<typeof createStartupHomeProject>[0]) {
  const home = createStartupHomeProject(input);
  const remaining = input.spawning.cash.horizon+1-8;
  const frames = projectFrames(home,8);
  const saved = home.checkpoint(),restored = createStartupHomeProject(input,JSON.parse(JSON.stringify(saved)));
  frames.push(...projectFrames(home,remaining)); restored.advance(remaining);
  const result = home.result();
  return { through: result.through,bank: result.spawning.cash,frames,
    sources: result.sources.map(source => ({ source: source.id,receipts: source.delivery.receipts })),
    openingStock: input.sources.map(source => ({ source: source.id,energy: source.initial?.containerEnergy ?? 0,
      bookings: source.motion.openings?.flatMap(opening => opening.pickupBooking ? [{ request: opening.request,...opening.pickupBooking }] : []) ?? [] })),
    openingSink: { free: input.sink.freeCapacity,bookings: input.sources.flatMap(source =>
      source.motion.openings?.flatMap(opening => opening.sinkBooking ? [{ request: opening.request,...opening.sinkBooking }] : []) ?? []) },
    openingBank: input.spawning.cash.homeEnergy,births: result.spawning.births,
    sameReplay: JSON.stringify(home.checkpoint()) === JSON.stringify(restored.checkpoint()) };
}

function deferred(reason: string,actor?: string) {
  return { status: 'deferred' as const,tick: Game.time,reason,actor };
}
