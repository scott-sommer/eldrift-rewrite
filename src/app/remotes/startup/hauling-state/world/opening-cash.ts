import type { StartupSpawnInput } from '../../../../../capabilities/economy/startup/spawn-model';
import type { HomeHaulingInput } from './model';

/** An explicit cash perimeter binds opening capital to active home stores, excluding carried cargo. */
export function validateOpeningCash(home: HomeHaulingInput,spawning: Omit<StartupSpawnInput,'liveNames'>,ids: readonly string[] | undefined): void {
  if (!ids) return;
  const eligible = home.inventories.filter(store => store.active && store.room === home.home);
  const selected = new Set(ids);
  if (!ids.length || selected.size !== ids.length || ids.some(id => !eligible.some(store => store.id === id))) {
    throw new Error('Invalid opening cash stores');
  }
  const stores = eligible.filter(store => selected.has(store.id));
  if (spawning.cash.homeEnergy !== stores.reduce((sum,store) => sum+store.energy,0)) throw new Error('Opening cash differs from physical stores');
  validateSpawnBalances(stores,spawning.funding.energyLayout?.structures ?? []);
}

function validateSpawnBalances(stores: HomeHaulingInput['inventories'],points: readonly { id: string; energy: number; capacity: number }[]): void {
  for (const point of points) {
    const store = stores.find(store => store.id === point.id);
    if (store?.energy !== point.energy || store.capacity !== point.capacity) throw new Error('Opening spawn structure balance mismatch');
  }
}
