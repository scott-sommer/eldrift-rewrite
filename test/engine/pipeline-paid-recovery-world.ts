import { createNativePaidHomeObservation } from '../../src/app/remotes/startup/home-observation/native';
import { createHomeHaulingWorld,resumeHomeHaulingWorld } from '../../src/app/remotes/startup/hauling-state/world/driver';
import { createTransferJournal } from '../../src/features/logistics/transfer-journal';
import { createTransitPlan,initialTransitState } from '../../src/capabilities/movement/transit/plan';
import type { PaidRecoveryCapture } from '../../src/app/remotes/startup/recovery-observation/native';
import type { PaidHomeObservation } from '../../src/app/remotes/startup/home-observation/model';
import type { HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import type { StatePort } from '../../src/persistence/versioned-state';

export function probeRecoveryHomeSettlement(state: StatePort,initial: PaidHomeObservation,capture: PaidRecoveryCapture) {
  const historical = initial.sources.flatMap(source => source.couriers).find(worker => worker.paid.request === capture.name)?.route;
  if (!historical) throw new Error('Missing historical native recovery route');
  const result = createNativePaidHomeObservation(state,{ availableEnergy: (_home,energy) => energy })({
    home: initial.home,endpoint: initial.endpoint.id,groups: [],requireActivated: true,retainedRecovery: [{ context: capture.context,historical }],
  });
  if (result.status !== 'ready') throw new Error(result.reason);
  const home = result.observation;
  const configure = (): HomeWorldEnvironment => settlementEnvironment(home);
  const world = createHomeHaulingWorld(home,configure,{ minimumBatch: 1,requestLifetime: 100 });
  const resumed = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  const frame = settlementFrame(home,capture.unit);
  const step = world.step(frame),replay = resumed.step(frame);
  const journal = createTransferJournal({ read: key => world.checkpoint().state.find(record => record.key === key)?.value,
    write() { throw new Error('Cannot write checkpoint'); } },capture.unit).peek();
  return { sameReplay: JSON.stringify(step) === JSON.stringify(replay),deliveries: step.deliveries,effects: step.effects,journal,
    openingBank: home.endpoint.energy,closingBank: world.snapshot().inventories.find(store => store.id === home.endpoint.id)?.energy };
}

function settlementFrame(home: PaidHomeObservation,unit: string) {
  const actors = home.bodies.filter(body => body.unit !== unit).map(body => {
    const worker = home.workers.find(worker => worker.name === body.name)!;
    const plan = createTransitPlan({ unit: body.unit,order: body.name,owner: 'fixture',priority: 0,weight: 0,recovery: 2,origin: worker.position,path: [] });
    return { plan,state: { ...initialTransitState(plan,home.observedAt),fatigue: worker.fatigue } };
  });
  return { tick: home.observedAt,operations: [{ kind: 'settle' as const }],
    outside: { plans: actors.map(actor => ({ ...actor.plan,order: actor.plan.order! })),states: actors.map(actor => actor.state),requestedUnits: [],occupants: [] },
    settlementOrder: (intents: readonly { id: string }[]) => intents.map(intent => intent.id),
    postprocessOrder: (operations: readonly { key: string }[]) => operations.map(operation => operation.key) };
}

function settlementEnvironment(home: PaidHomeObservation): HomeWorldEnvironment {
  const invalidDispatch = (): never => { throw new Error('Settlement-only probe dispatched an actor'); };
  return { legal: () => true,terrain: () => 2,authority: () => undefined,visible: room => !!Game.rooms[room],endpoint: () => undefined,roomPolicy: invalidDispatch,
    lifecycleRoster: () => home.control.units!.units,
    courierBanking: { policy: { terminalReserve: 0 },environment: {
      eligible: invalidDispatch,homeReady: invalidDispatch,routeReady: invalidDispatch,retire: invalidDispatch,acceptsEnergy: invalidDispatch,
      acceptsSink: invalidDispatch,destinations: invalidDispatch,target: invalidDispatch,approach: invalidDispatch,
      capacityPool: invalidDispatch,
    } } };
}
