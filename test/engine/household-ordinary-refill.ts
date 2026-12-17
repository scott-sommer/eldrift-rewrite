import { ordinaryRefillFrame } from '../../src/app/remotes/startup/household/ordinary-refill-frame';
import { createLogisticsRequests } from '../../src/features/logistics/request-store';
import type { LogisticsRequest } from '../../src/capabilities/logistics/request';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { createMatrixSnapshots } from '../../src/adapters/screeps/matrix-snapshots';
import type { SpawnRequest } from '../../src/capabilities/spawning/request';
import { forecastRefiller } from './household-born-refiller';
import type { RefillGeometry } from './household-born-refiller';

/** Sealed from the observed opening stocks and the published placement before either birth settles. */
export function forecastOrdinaryRefill(spawn: StructureSpawn,request: SpawnRequest,buyer: SpawnRequest,opening: { tick: number; spawnEnergy: number; storage: number },pending: readonly LogisticsRequest[]) {
  const storage = spawn.room.storage!,home = spawn.room.name;
  const origin = movementPosition(spawn.pos),source = movementPosition(storage.pos),exit = request.placement!.exit;
  const geometry: RefillGeometry = { home,spawn: { id: spawn.id,position: origin,exit },
    source: { id: storage.id,position: source,pickup: source },destination: { id: spawn.id,position: origin,deposit: origin } };
  const { tick,spawnEnergy } = opening;
  const pinned = { ...request,readyAt: Game.time };
  const requests = [pinned,buyer].map(order => ({ ...order,readyAt: Math.max(0,order.readyAt-tick),expiresAt: order.expiresAt-tick }));
  const funding = { capacity: 300,initialEnergy: spawnEnergy,refills: [],
    energyLayout: { structures: [{ id: spawn.id,kind: 'spawn' as const,energy: spawnEnergy,capacity: 300 }],
      orders: [{ spawn: spawn.id,structures: [spawn.id] }],regeneration: { eligibleSpawns: [spawn.id],otherRoomEnergy: 0 } } };
  const matrix = createMatrixSnapshots().prepare([home],{ roadCost: 1,avoidUnits: false }).matrix(home)!;
  return forecastRefiller({ room: home,requests,spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set(),unaffordable: 'skip',
    funding,cash: { homeEnergy: spawnEnergy+opening.storage,protectedEnergy: 0,horizon: 35,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
        geometry,storage,request.id,tick,opening.storage,(now,before,active) => ordinaryRefillFrame(now,{ tick: now,bodies: before.physical.bodies, inventories: before.physical.inventory.stores },
      active,geometry,request.id,matrix,1000),state => {
      const queue = createLogisticsRequests(state,home);
      for (const item of pending) queue.submit(item,tick);
    });
}
