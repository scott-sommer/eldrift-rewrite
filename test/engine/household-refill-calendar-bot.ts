import { forecastBornRefiller } from './household-born-refiller';
import { bindHomeMotion } from '../../src/app/remotes/startup/projection/motion/home-assembly';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupDeliveryInput } from '../../src/capabilities/economy/startup/delivery-model';
import { openState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createNativeRefillSelection } from '../../src/app/remotes/startup/household/refill-selection';
import type { HouseholdTravelPlan } from '../../src/capabilities/economy/startup/household/travel';
import { createStartupHousehold } from '../../src/capabilities/economy/startup/household/timeline';
import { startupDeliveryInput } from '../fixtures/startup-delivery';
import type { Position } from '../../src/capabilities/movement/step';

const home = 'W0N1';
const distributor = 'refill-distributor';
const buyer = 'refill-buyer';
const horizon = 30;
const point = (x: number): Position => ({ room: home,x,y: 15 });
type Stocks = { spawn: number; storage: number; cargo: number; bank: number };
interface Proof {
  plan: HouseholdTravelPlan;
  trips: number;
  expiredBuyer: string;
  calls: { tick: number; kind: string }[];
  expected: Stocks[];
  physical: ReturnType<typeof forecastBornRefiller>;
  actual: Stocks[];
  shared: ReturnType<typeof sharedCalendar>;
  result: ReturnType<ReturnType<typeof createStartupHousehold>['result']>;
}

export function loop(): void {
  const memory = Memory as Memory & { householdRefill?: Proof };
  const spawn = Game.spawns.Spawn1!, storage = spawn.room.storage!;
  if (Game.time === 1) openState(createMemoryPort(() => Memory),'operator/config',operatorSchema);
  const proof = memory.householdRefill ??= forecast(spawn,storage);
  const creep = Game.creeps[distributor], cargo = creep?.store.energy ?? 0;
  proof.actual.push(stocks(spawn.store.energy,storage.store.energy,cargo));
  if (Game.time === 1) {
    record(proof,'birth',spawn.spawnCreep([CARRY,MOVE],distributor,{ directions: [spawn.pos.getDirectionTo(proof.plan.spawn.exit.x,proof.plan.spawn.exit.y)],energyStructures: [spawn] }));
  }
  if (Game.time >= 8 && !Game.creeps[buyer] && !spawn.spawning && spawn.store.energy >= 100) {
    record(proof,'buyer',spawn.spawnCreep([MOVE,MOVE],buyer,{ directions: [TOP],energyStructures: [spawn] }));
  }
  if (creep && !creep.spawning) refill(proof,creep,spawn,storage);
}

function forecast(spawn: StructureSpawn,storage: StructureStorage): Proof {
  const base = startupDeliveryInput(), body = ['carry','move'] as const;
  base.project.spawning = { room: home,requests: [{ id: buyer,name: buyer,owner: 'local',room: home,body: ['move','move'],priority: 0,readyAt: 7,expiresAt: 31,placement: { spawn: spawn.id,exit: { ...point(14),y: 14 } } }],
    spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set(),unaffordable: 'skip',
    funding: { capacity: 300,initialEnergy: spawn.store.energy,refills: [] },
    cash: { homeEnergy: spawn.store.energy+storage.store.energy,protectedEnergy: 0,horizon,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } };
  base.homeSink = { capacity: storage.store.getCapacity(),freeCapacity: storage.store.getFreeCapacity(),changes: [] };
  base.project.workers = [];
  base.project.remainingProgress = 0;
  base.couriers = [];
  const select = createNativeRefillSelection(createMemoryPort(() => Memory),1000);
  const demand = {
    buyer,carrier: { id: distributor,name: distributor,owner: 'local',room: home,body: [...body],priority: -1,readyAt: 0,expiresAt: 31 },
  };
  const expired = select(expiredBuyer(base),demand);
  const result = select(base,demand);
  if (result.status !== 'ready') throw new Error('Refill calendar refused: '+result.reason);
  const model = createStartupHousehold({ ...result.input.household!,spawning: result.input.project.spawning });
  const expected = [stocks(spawn.store.energy,storage.store.energy,0)];
  for (let tick=0; tick<=horizon; tick++) {
    model.begin(tick);
    model.finish();
    const frame = model.checkpoint();
    expected.push(stocks(frame.spawning.energy!.points[0]!.energy,frame.endpointEnergy,frame.redistribution.trips.reduce((sum,trip) => sum+trip.cargo,0)));
  }
  return { plan: result.plan,expiredBuyer: expired.status === 'ready' ? 'ready' : expired.reason,trips: result.input.household!.redistribution.trips.length,
    physical: forecastBornRefiller(result.input.project.spawning,result.plan,storage,distributor,result.input.household!.redistribution.trips.length),calls: [],expected,actual: [],result: model.result(),shared: sharedCalendar(result.input) };
}

function expiredBuyer(base: StartupDeliveryInput): StartupDeliveryInput {
  const { project } = base, { spawning } = project;
  return { ...base,project: { ...project,spawning: { ...spawning,
    requests: spawning.requests.map(request => ({ ...request,expiresAt: 10 })) } } };
}

function refill(proof: Proof,creep: Creep,spawn: StructureSpawn,storage: StructureStorage): void {
  const loaded = creep.store.energy > 0;
  if (!loaded && proof.calls.filter(call => call.kind === 'pickup').length >= proof.trips) return;
  const target = loaded ? proof.plan.destination.deposit : proof.plan.source.pickup;
  if (!creep.pos.isEqualTo(target.x,target.y)) {
    record(proof,'move',creep.move(creep.pos.getDirectionTo(target.x,target.y)));
    return;
  }
  if (loaded) record(proof,'deposit',creep.transfer(spawn,RESOURCE_ENERGY,50));
  else record(proof,'pickup',creep.withdraw(storage,RESOURCE_ENERGY,50));
}
function stocks(spawn: number,storage: number,cargo: number): Stocks {
  return { spawn,storage,cargo,bank: spawn+storage+cargo };
}
function record(proof: Proof,kind: string,code: ScreepsReturnCode): void {
  if (code !== OK) throw new Error(kind+' refused: '+code);
  proof.calls.push({ tick: Game.time,kind });
}

function sharedCalendar(input: StartupDeliveryInput) {
  const draft = { ...input,motion: { routes: [],blockers: [],terrain: [] } };
  const captured = bindHomeMotion([draft,draft],['east','north'],Game.time,input.homeSink.freeCapacity);
  if (captured.status !== 'captured') throw new Error('Shared refill calendar refused: '+captured.reason);
  const model = createStartupHomeProject(captured.input);
  model.advance(horizon+1);
  const result = model.result();
  return { household: result.household,competingBirthEnergy: result.competingBirthEnergy,births: result.spawning.births,
    endingEnergy: result.spawning.cash.endingEnergy,sourceCredit: result.sources.map(source => source.projectReturn.deliveredEnergy) };
}
