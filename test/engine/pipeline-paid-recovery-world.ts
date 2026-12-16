import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import type { PathResult } from '../../src/capabilities/movement/path-model';
import { createMovementPaths } from '../../src/adapters/screeps/movement-paths';
import { createPathService } from '../../src/capabilities/movement/path-service';
import { createNativePaidHomeObservation } from '../../src/app/remotes/startup/home-observation/native';
import { createHomeHaulingWorld,resumeHomeHaulingWorld } from '../../src/app/remotes/startup/hauling-state/world/driver';
import { createTransferJournal } from '../../src/features/logistics/transfer-journal';
import { createTransitPlan,initialTransitState } from '../../src/capabilities/movement/transit/plan';
import type { PaidRecoveryCapture } from '../../src/app/remotes/startup/recovery-observation/native';
import type { PaidHomeObservation } from '../../src/app/remotes/startup/home-observation/model';
import { withinRange } from '../../src/capabilities/movement/path-model';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import type { HomeWorldShared,HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import type { StatePort } from '../../src/persistence/versioned-state';

export function probeRecoveryHomeSettlement(state: StatePort,initial: PaidHomeObservation,capture: PaidRecoveryCapture) {
  const { home,discovered } = recoveryHome(state,initial,capture);
  const configure = (): HomeWorldEnvironment => settlementEnvironment(home);
  const world = createHomeFinancialForecast(home,configure,{ minimumBatch: 1,requestLifetime: 100 },{
    sources: [],cashStores: [home.endpoint.id],spawning: { room: home.home,requests: [],spawns: [],liveNames: new Set(),unaffordable: 'skip',
      funding: { capacity: 0,initialEnergy: 0,refills: [] },
      cash: { homeEnergy: home.endpoint.energy,protectedEnergy: 0,horizon: 1,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
  });
  const resumed = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(world.checkpoint())),configure);
  const frame = settlementFrame(home,new Set(discovered));
  const step = world.step(() => frame),replay = resumed.step(() => frame),closed = world.checkpoint();
  const journal = createTransferJournal({ read: key => closed.physical.state.find(record => record.key === key)?.value,
    write() { throw new Error('Cannot write checkpoint'); } },capture.unit).peek();
  return { discovered,sameReplay: JSON.stringify(step) === JSON.stringify(replay) && JSON.stringify(closed) === JSON.stringify(resumed.checkpoint()),
    deliveries: step.physical.deliveries,effects: step.physical.effects,journal,receipts: step.receipts,
    openingBank: home.endpoint.energy,closingBank: closed.physical.inventory.stores.find(store => store.id === home.endpoint.id)?.energy,
    fundingBank: closed.financial.funding.bank,deliveredEnergy: closed.financial.accounting.state.deliveredEnergy };
}

function settlementFrame(home: PaidHomeObservation,units: ReadonlySet<string>) {
  const actors = home.bodies.filter(body => !units.has(body.unit)).map(body => {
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

function recoveryHome(state: StatePort,initial: PaidHomeObservation,capture: PaidRecoveryCapture) {
  const result = createNativePaidHomeObservation(state,{ availableEnergy: (_home,energy) => energy })({
    home: initial.home,endpoint: initial.endpoint.id,groups: [],requireActivated: true,
  });
  if (result.status !== 'ready') throw new Error(result.reason);
  const home = result.observation;
  const discovered = home.recovery?.map(worker => worker.capture.unit) ?? [];
  if (!discovered.includes(capture.unit)) throw new Error('Automatic discovery omitted the native banking courier');
  return { home,discovered };
}

export function probeRecoveryHomeDispatch(state: StatePort,initial: PaidHomeObservation,capture: PaidRecoveryCapture) {
  const { home,discovered } = recoveryHome(state,initial,capture);
  const sink = Game.getObjectById(capture.task!.request.sink as Id<StructureStorage>);
  if (!sink) throw new Error('Missing native banking sink');
  const target = movementPosition(sink.pos);
  const searches: PathResult[] = [];
  const configure = (shared: HomeWorldShared) => dispatchEnvironment(home,shared,target,searches);
  const world = createHomeHaulingWorld(home,configure,{ minimumBatch: 1,requestLifetime: 100 });
  const baseline = settlementFrame(home,new Set(discovered));
  const rows = [];
  let outside = baseline.outside;
  for (let offset = 0; offset < 3; offset++) {
    const frame = { ...baseline,outside,tick: home.observedAt+offset,operations: [
      ...baseline.operations,{ kind: 'paid' as const,name: capture.name,work: true },
    ] };
    const restored = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(world.checkpoint())),configure);
    const step = world.step(frame),replay = restored.step(frame);
    outside = { ...outside,states: step.transit.states.filter(state => !discovered.includes(state.unit)) };
    rows.push({ visits: step.visits,denied: step.transit.resolution.denied,tick: step.tick,sameReplay: JSON.stringify(step) === JSON.stringify(replay),deliveries: step.deliveries,effects: step.effects,
      position: world.snapshot().bodies.find(body => body.unit === capture.unit)!.position,
      energy: world.snapshot().inventories.find(store => store.id === capture.unit)!.energy });
  }
  return { unit: capture.unit,rows,searches };
}

function dispatchEnvironment(home: PaidHomeObservation,shared: HomeWorldShared,target: PaidRecoveryCapture['position'],searches: PathResult[]): HomeWorldEnvironment {
  const environment = settlementEnvironment(home),bank = environment.courierBanking!.environment;
  Object.assign(bank,{
    eligible: () => true,homeReady: () => true,routeReady: () => true,retire: () => ({ status: 'done' }),acceptsEnergy: () => true,
    acceptsSink: () => true,destinations: () => [],
    capacityPool: (id: string) => home.inventories.find(store => store.id === id)!.capacityPool,
  });
  bank.target = (worker,_request,phase) => ({ status: 'visible',inRange: phase === 'deliver' && withinRange(shared.body(worker.unit).position,target,1),accepting: true });
  const search = nativeRecoverySearch(shared);
  environment.courierBanking!.path = (...args) => {
    const result = search(...args);
    searches.push(result);
    return result;
  };
  bank.approach = (worker,binding) => shared.recoverCourier(worker.name,{ owner: binding.scope,destination: target,range: 1,policy: { allowedRooms: [home.home],blockedRooms: [] } });
  return environment;
}

function nativeRecoverySearch(shared: HomeWorldShared): NonNullable<NonNullable<HomeWorldEnvironment['courierBanking']>['path']> {
  const preparation = createMovementPaths(),paths = createPathService(preparation.search,shared.inventory.tick);
  return (worker,position,command,tick) => {
    const creep = Game.creeps[worker.name];
    if (creep?.id !== worker.unit) return { status: 'no-route',reason: 'missing-native-body' };
    const request = preparation.prepare(creep,{ tick,position,destination: command.destination,range: command.range,
      fatigue: shared.body(worker.unit).fatigue,allowPartial: false },true,
      { ...command.policy,version: 'fixture-recovery',costs: {},maximumRooms: 1 });
    return paths.find(request);
  };
}
