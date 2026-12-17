import type { IntelPowerBank } from '../features/intel/model';

export function observePowerBank(bank: StructurePowerBank, tick: number): IntelPowerBank {
  return { hits: bank.hits,power: bank.power,expiresAt: tick+bank.ticksToDecay };
}
