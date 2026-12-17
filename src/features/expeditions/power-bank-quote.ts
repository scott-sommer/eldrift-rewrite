export interface PowerBankObservation {
  id: string;
  observedAt: number;
  expiresAt: number;
  hits: number;
  power: number;
}
export interface ExpeditionWindow {
  arrival: number;
  expiresAt: number;
}
export interface PowerBankFleet {
  combat: ExpeditionWindow & { damagePerTick: number; sustainableTicks: number };
  haul: ExpeditionWindow & { capacity: number; pickupTicks: number; returnTicks: number };
}
type Refusal = 'stale-observation' | 'bank-decay' | 'combat-endurance' | 'haul-capacity' | 'haul-arrival' | 'haul-lifetime';
type PowerBankQuote =
  | { status: 'refused'; reason: Refusal }
  | { status: 'feasible'; bank: string; attackTicks: number; brokenAt: number; deliveredAt: number; power: number };

const refuse = (reason: Refusal): PowerBankQuote => ({ status: 'refused',reason });
const natural = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/** Arrival means ready to issue an action. Its result is visible on the following tick. */
export function quotePowerBank(bank: PowerBankObservation, tick: number, fleet: PowerBankFleet): PowerBankQuote {
  validate(bank,tick,fleet);
  if (bank.observedAt !== tick) return refuse('stale-observation');
  const { combat,haul } = fleet;
  const attackTicks = Math.ceil(bank.hits/combat.damagePerTick);
  const brokenAt = combat.arrival+attackTicks;
  if (!Number.isSafeInteger(brokenAt) || brokenAt >= bank.expiresAt) return refuse('bank-decay');
  if (attackTicks > combat.sustainableTicks || brokenAt > combat.expiresAt) return refuse('combat-endurance');
  if (haul.capacity < bank.power) return refuse('haul-capacity');
  if (haul.arrival > brokenAt) return refuse('haul-arrival');
  const deliveredAt = brokenAt+haul.pickupTicks+haul.returnTicks+1;
  if (!Number.isSafeInteger(deliveredAt) || deliveredAt > haul.expiresAt) return refuse('haul-lifetime');
  return { status: 'feasible',bank: bank.id,attackTicks,brokenAt,deliveredAt,power: bank.power };
}

function validate(bank: PowerBankObservation, tick: number, { combat,haul }: PowerBankFleet): void {
  if (typeof bank.id !== 'string' || !bank.id || ![tick,bank.observedAt,bank.expiresAt,haul.returnTicks,haul.capacity,combat.sustainableTicks].every(natural)) {
    throw new Error('Invalid power-bank observation or fleet clock');
  }
  if (![bank.hits,bank.power,combat.damagePerTick,haul.pickupTicks].every(value => natural(value) && value > 0)) {
    throw new Error('Invalid power-bank quantity or service time');
  }
  if (bank.observedAt > tick || ![combat,haul].every(window => natural(window.arrival) && natural(window.expiresAt)
    && window.arrival >= tick && window.expiresAt > window.arrival)) throw new Error('Invalid expedition window');
}
