import type { StartupSpawnInput } from '../../../../../capabilities/economy/startup/spawn-model';
import type { HomeHaulingInput } from './model';

/** An explicit cash perimeter binds opening capital to active home stores, excluding carried cargo. */
export function validateOpeningCash(home: HomeHaulingInput,spawning: Omit<StartupSpawnInput,'liveNames'>,ids: readonly string[] | undefined,carriers: readonly string[]): readonly string[] | undefined {
  if (!ids) {
    if (carriers.length) throw new Error('Cash carriers require scoped home stores');
    return undefined;
  }
  const eligible = home.inventories.filter(store => store.active && store.room === home.home);
  const selected = new Set(ids);
  if (!ids.length || selected.size !== ids.length || ids.some(id => !eligible.some(store => store.id === id))) {
    throw new Error('Invalid opening cash stores');
  }
  const stores = eligible.filter(store => selected.has(store.id));
  const cargo = qualifiedCashCargo(home,carriers);
  if (spawning.cash.homeEnergy !== [...stores,...cargo].reduce((sum,store) => sum+store.energy,0)) throw new Error('Opening cash differs from physical stores');
  validateSpawnBalances(stores,spawning.funding.energyLayout?.structures ?? []);
  return [...ids,...carriers];
}

function validateSpawnBalances(stores: HomeHaulingInput['inventories'],points: readonly { id: string; energy: number; capacity: number }[]): void {
  for (const point of points) {
    const store = stores.find(store => store.id === point.id);
    if (store?.energy !== point.energy || store.capacity !== point.capacity) throw new Error('Opening spawn structure balance mismatch');
  }
}

function qualifiedCashCargo(home: HomeHaulingInput,ids: readonly string[]) {
  const remote = new Set([
    ...home.sources.flatMap(source => [...source.miners.map(miner => miner.observation.unit),...source.couriers.map(courier => courier.opening.observed.unit)]),
    ...(home.recovery ?? []).map(courier => courier.capture.unit),
  ]);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate cash carrier');
  return ids.map(id => {
    const body = home.bodies.find(body => body.unit === id);
    if (!body || remote.has(id) || !body.inventory.active || body.inventory.room !== home.home) throw new Error('Invalid cash carrier');
    return body.inventory;
  });
}
