import type { StartupScheduledBirth } from '../../../../../capabilities/economy/startup/spawn-model';
type Balance = { id: string; energy: number };

export function spawnAdmissionDebits(before: Balance[] | undefined,after: Balance[] | undefined,births: readonly StartupScheduledBirth[]) {
  if (!births.length) return [];
  if (!before || !after) throw new Error('Physical spawn admission requires a structure energy layout');
  const debits = before.flatMap((point,index) => {
    const next = after[index];
    if (next?.id !== point.id || next.energy > point.energy) throw new Error('Invalid spawn admission balance');
    return point.energy === next.energy ? [] : [{ id: point.id,before: point.energy,amount: point.energy-next.energy }];
  });
  if (debits.reduce((sum,debit) => sum+debit.amount,0) !== births.reduce((sum,birth) => sum+birth.cost,0)) throw new Error('Physical spawn debit total mismatch');
  return debits;
}
