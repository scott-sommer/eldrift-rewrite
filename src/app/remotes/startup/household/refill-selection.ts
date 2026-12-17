import { nativeSpawnEnergyStructures } from '../../../../adapters/screeps/spawn-energy';
import type { BodyPart } from '../../../../capabilities/spawning/body';
import { createStartupHousehold } from '../../../../capabilities/economy/startup/household/timeline';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import { canStandAt } from '../../../../adapters/screeps/service-position';
import { bodyCost } from '../../../../capabilities/spawning/body';
import type { SpawnRequest } from '../../../../capabilities/spawning/request';
import type { StartupDeliveryInput } from '../../../../capabilities/economy/startup/delivery-model';
import type { HouseholdTravelPlan } from '../../../../capabilities/economy/startup/household/travel';
import { selectWorkService } from '../../../../features/work/service-tiles';
import type { StatePort } from '../../../../persistence/versioned-state';
import { createNativeHouseholdProposal } from './proposal';

interface RefillDemand {
  carrier: Omit<SpawnRequest,'placement'>;
  buyer: string;
}

/** A finite refill quote for a known queued buyer, using the room's current storage and spawn geometry. */
export function createNativeRefillSelection(state: StatePort,maximumOps: number) {
  const quote = createNativeHouseholdProposal(state,maximumOps);
  return (base: StartupDeliveryInput,demand: RefillDemand,guard: () => boolean = () => true) => {
    if (!guard()) return deferred('admission');
    const { carrier } = demand,context = observeRefill(base,demand.buyer);
    if (context.status !== 'observed') return context;
    const { room,storage,spawn,buyer } = context;
    const supply = refillSupply(carrier,buyer,spawn);
    if (!supply) return deferred('refill-demand');
    const plan = selectHouseholdRefillRoute(room,spawn,storage,carrier.body);
    if (!plan) return deferred('refill-service');
    const result = quote(base,{ ...supply,observedAt: Game.time,plan,
      request: { ...carrier,placement: { spawn: spawn.id,exit: plan.spawn.exit } },
      regeneration: { eligibleSpawns: nativeSpawnEnergyStructures(room).filter(point => point.structureType === 'spawn').map(point => point.id),otherRoomEnergy: 0 } },guard);
    if (result.status !== 'ready') return result;
    const verification = verifyRefill(result.input,buyer.id,supply,guard);
    return verification ? deferred(verification) : { ...result,plan };
  };
}

function observeRefill(base: StartupDeliveryInput,buyerId: string) {
  const { spawning } = base.project;
  const buyer = spawning.requests.find(request => request.id === buyerId);
  const room = Game.rooms[spawning.room],storage = room?.storage;
  if (!buyer?.placement || !room?.controller?.my || !storage) return deferred('refill-context');
  const spawn = Game.getObjectById(buyer.placement.spawn as Id<StructureSpawn>);
  if (!spawn?.my || spawn.room.name !== room.name || spawn.spawning) return deferred('refill-spawn');
  if (!spawning.spawns.some(slot => slot.id === spawn.id && slot.availableAt === 0)) return deferred('refill-spawn');
  return { status: 'observed' as const,room,storage,spawn,buyer };
}

function verifyRefill(input: StartupDeliveryInput,buyer: string,supply: { energy: number; trips: number },guard: () => boolean) {
  const { spawning } = input.project;
  const timeline = createStartupHousehold({ ...input.household!,spawning });
  let paid = false, delivered = 0;
  const target = supply.energy*supply.trips;
  for (let tick = 0; tick <= spawning.cash.horizon; tick++) {
    if (!guard()) return 'admission';
    const births = timeline.begin(tick);
    paid ||= births.some(birth => birth.request === buyer);
    delivered += timeline.finish().delivered;
    if (paid && delivered === target) return guard() ? undefined : 'admission';
  }
  return 'refill-unfulfilled';
}

function refillSupply(carrier: RefillDemand['carrier'],buyer: SpawnRequest,spawn: StructureSpawn) {
  const energy = carrier.body.filter(part => part === 'carry').length*50;
  const afterBirth = spawn.store.energy-bodyCost(carrier.body), cost = bodyCost(buyer.body);
  if (!energy || !carrier.body.includes('move') || carrier.body.some(part => part !== 'move' && part !== 'carry')) return;
  if (afterBirth < 0 || afterBirth >= cost || cost > spawn.store.getCapacity(RESOURCE_ENERGY)) return;
  const trips = Math.ceil((cost-afterBirth)/energy);
  if (trips > 64) return;
  return { energy,trips };
}

export function selectHouseholdRefillRoute(room: Room,spawn: StructureSpawn,storage: StructureStorage,body: readonly BodyPart[]): HouseholdTravelPlan | undefined {
  const origin = movementPosition(spawn.pos), source = movementPosition(storage.pos);
  const standable = (point: typeof origin) => canStandAt(room,point);
  const exit = selectWorkService(origin,source,1,point => standable(point)
    && !room.lookForAt(LOOK_CREEPS,point.x,point.y).length && !room.lookForAt(LOOK_POWER_CREEPS,point.x,point.y).length);
  const pickup = exit && selectWorkService(source,exit,1,standable);
  const deposit = pickup && selectWorkService(origin,pickup,1,standable);
  if (!exit || !pickup || !deposit) return;
  return { home: room.name,body,spawn: { id: spawn.id,position: origin,exit },
    source: { id: storage.id,position: source,pickup },destination: { id: spawn.id,position: origin,deposit } };
}

function deferred(reason: string) { return { status: 'deferred' as const,reason }; }
