import type { EnergyInventory } from './model';
export interface EnergyAdmissionDebit { id: string; before: number; amount: number }

/** Verify the full debit batch before changing any store. */
export function debitAdmission<T extends EnergyInventory>(stores: Map<string,T>,debits: readonly EnergyAdmissionDebit[]): void {
  if (new Set(debits.map(debit => debit.id)).size !== debits.length) throw new Error('Duplicate energy admission debit');
  const next = debits.map(debit => {
    const store = stores.get(debit.id);
    if (!store || store.energy !== debit.before || !validAmount(debit)) throw new Error('Physical spawn debit mismatch');
    return { ...store,energy: store.energy-debit.amount,usedCapacity: store.usedCapacity-debit.amount,
      freeEnergyCapacity: store.freeEnergyCapacity+debit.amount };
  });
  for (const store of next) stores.set(store.id,store);
}

function validAmount(debit: EnergyAdmissionDebit): boolean {
  return Number.isSafeInteger(debit.amount) && debit.amount > 0 && debit.amount <= debit.before;
}
