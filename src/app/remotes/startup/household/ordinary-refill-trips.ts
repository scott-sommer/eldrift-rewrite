import type { StartupScheduledBirth } from '../../../../capabilities/economy/startup/spawn-model';
import type { StartupRedistributionTrip } from '../../../../capabilities/economy/startup/redistribution/model';
import type { EnergyEffect,EnergyTransferEffect } from '../../../../capabilities/resources/energy-inventory/model';

interface RefillIdentity { unit: string; source: string; destination: string; epoch: number }
interface RefillTransfer { pickup: EnergyTransferEffect; deposit: EnergyTransferEffect }

/** Convert settled movements of one carrier into the finite schedule the shared cash model can validate. */
export function quoteOrdinaryRefillTrips(effects: readonly EnergyEffect[],identity: RefillIdentity,carrier: StartupScheduledBirth | string,minimumEnergy?: number): StartupRedistributionTrip[] | undefined {
  const prefix = minimumEnergy === undefined ? effects : refillFundingPrefix(effects,identity,minimumEnergy);
  const transfers = pairTransfers(prefix,identity);
  if (!transfers?.length || transfers.length > 64) return undefined;
  const request = typeof carrier === 'string' ? carrier : carrier.request;
  const birth = typeof carrier === 'string' ? undefined : carrier;
  return transfers.map(({ pickup,deposit },index) => {
    const next = transfers[index+1];
    return { id: request+':trip'+index,request,destination: identity.destination,
      ...(birth ? { birth: { spawn: birth.spawn,startAt: birth.startAt,activeAt: birth.activeAt,cost: birth.cost } } : {}),
      pickupAt: pickup.issuedAt-identity.epoch,loadedTicks: deposit.issuedAt-pickup.issuedAt-1,
      returnTicks: next ? next.pickup.issuedAt-deposit.issuedAt-1 : 0,energy: pickup.amount };
  });
}

function refillFundingPrefix(effects: readonly EnergyEffect[],identity: RefillIdentity,minimumEnergy: number): readonly EnergyEffect[] {
  let delivered = 0;
  for (const [index,effect] of effects.entries()) {
    if (effect.kind !== 'transfer' || refillPhase(effect,identity) !== 'deposit') continue;
    delivered += effect.amount;
    if (delivered >= minimumEnergy) return effects.slice(0,index+1);
  }
  return [];
}

function pairTransfers(effects: readonly EnergyEffect[],identity: RefillIdentity) {
  const transfers: RefillTransfer[] = [];
  let pending: EnergyTransferEffect | undefined,last = identity.epoch-1;
  for (const effect of effects) {
    if (!energyForCarrier(effect,identity.unit) || !effect.amount) continue;
    if (!validClock(effect,last)) return undefined;
    last = effect.issuedAt;
    const phase = refillPhase(effect,identity);
    if (phase === 'pickup' && !pending) {
      pending = effect;
    } else if (phase === 'deposit' && pending?.amount === effect.amount) {
      transfers.push({ pickup: pending,deposit: effect });
      pending = undefined;
    } else return undefined;
  }
  return pending ? undefined : transfers;
}

function validClock(effect: EnergyTransferEffect,previous: number): boolean {
  return effect.issuedAt > previous && effect.settledAt === effect.issuedAt+1;
}

function refillPhase(effect: EnergyTransferEffect,{ source,unit,destination }: RefillIdentity) {
  if (effect.kind === 'withdraw' && effect.source === source && effect.target === unit) return 'pickup';
  if (effect.kind === 'transfer' && effect.source === unit && effect.target === destination) return 'deposit';
  return undefined;
}

function energyForCarrier(effect: EnergyEffect,unit: string): effect is EnergyTransferEffect {
  return (effect.kind === 'withdraw' || effect.kind === 'transfer') && (effect.source === unit || effect.target === unit);
}
