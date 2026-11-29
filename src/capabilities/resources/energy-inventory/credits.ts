import type { EnergyInventory } from './model';
export interface EnergyAmbientCredit { id: string; before: number; amount: number }

export function creditAmbient<T extends EnergyInventory>(stores: Map<string,T>,credits: readonly EnergyAmbientCredit[]): void {
  if (new Set(credits.map(credit => credit.id)).size !== credits.length) throw new Error('Duplicate ambient energy credit');
  const next = credits.map(({ id,before,amount }) => {
    const store = stores.get(id);
    if (!store || store.energy !== before || amount !== 1 || store.freeEnergyCapacity < amount) throw new Error('Physical ambient energy mismatch');
    return { ...store,energy: store.energy+amount,usedCapacity: store.usedCapacity+amount,freeEnergyCapacity: store.freeEnergyCapacity-amount };
  });
  for (const store of next) stores.set(store.id,store);
}
