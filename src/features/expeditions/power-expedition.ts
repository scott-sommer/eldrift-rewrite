import { quotePowerBank } from './power-bank-quote';
import type { PowerBankFleet, PowerBankObservation } from './power-bank-quote';

export type ExpeditionPhase = 'travel' | 'rally' | 'engage' | 'collect' | 'return' | 'complete' | 'partial' | 'abandoned';
type TeamStatus = 'moving' | 'ready' | 'lost';
export interface PowerExpedition {
  bank: string;
  targetPower: number;
  bankExpiresAt: number;
  collectionDeadline: number;
  phase: ExpeditionPhase;
  lastTick: number;
  delivered: number;
}
export interface ExpeditionView {
  tick: number;
  sight: { kind: 'unseen' | 'empty' } | { kind: 'bank' | 'drop'; bank: string };
  routeSafe: boolean;
  combatFeasible: boolean;
  combat: TeamStatus;
  haul: TeamStatus;
  cargo: number;
  /** Cumulative, deduplicated home receipts for this expedition. */
  delivered: number;
  returned: boolean;
}
export type ExpeditionDecision = 'hold' | 'travel' | 'rally' | 'engage' | 'collect' | 'return' | 'finish';
export interface ExpeditionStep { state: PowerExpedition; decision: ExpeditionDecision }

export function startPowerExpedition(bank: PowerBankObservation,tick: number,fleet: PowerBankFleet) {
  const quote = quotePowerBank(bank,tick,fleet);
  if (quote.status !== 'feasible') return quote;
  const state: PowerExpedition = { bank: bank.id,targetPower: quote.power,bankExpiresAt: bank.expiresAt,
    collectionDeadline: fleet.haul.expiresAt-fleet.haul.returnTicks-1,phase: 'travel',lastTick: tick-1,delivered: 0 };
  return { status: 'started' as const,state,quote };
}

/** Advance from observations and confirmed receipts. Missing vision never supplies a drop witness. */
export function stepPowerExpedition(previous: PowerExpedition,view: ExpeditionView): ExpeditionStep {
  validateView(previous,view);
  if (view.tick === previous.lastTick || isTerminal(previous.phase)) return { state: previous,decision: 'hold' };
  const state = { ...previous,lastTick: view.tick,delivered: view.delivered };
  if (state.phase === 'return' || recallRequired(state,view)) return withReturn(state,view);
  if (view.sight.kind === 'drop') return view.sight.bank === state.bank ? collect(state,view) : withReturn(state,view);
  return approachBank(state,view);
}

function recallRequired(state: PowerExpedition,view: ExpeditionView): boolean {
  return !view.routeSafe || view.haul === 'lost' || view.tick >= state.collectionDeadline;
}
function approachBank(state: PowerExpedition,view: ExpeditionView): ExpeditionStep {
  if (targetUnavailable(state,view) || view.combat === 'lost' || !view.combatFeasible) return withReturn(state,view);
  if (view.combat !== 'ready' || view.haul !== 'ready') return assemble(state,view);
  if (view.sight.kind === 'unseen') return { state: { ...state,phase: 'rally' },decision: 'hold' };
  return { state: { ...state,phase: 'engage' },decision: 'engage' };
}
function targetUnavailable(state: PowerExpedition,view: ExpeditionView): boolean {
  return state.phase === 'collect' || view.sight.kind === 'empty' || view.tick >= state.bankExpiresAt
    || view.sight.kind === 'bank' && view.sight.bank !== state.bank;
}
function assemble(state: PowerExpedition,view: ExpeditionView): ExpeditionStep {
  if (view.sight.kind === 'bank' && view.sight.bank !== state.bank) return withReturn(state,view);
  return view.combat === 'ready' || view.haul === 'ready'
    ? { state: { ...state,phase: 'rally' },decision: 'rally' } : { state,decision: 'travel' };
}
function collect(state: PowerExpedition,view: ExpeditionView): ExpeditionStep {
  if (view.delivered+view.cargo >= state.targetPower) return withReturn(state,view);
  return { state: { ...state,phase: 'collect' },decision: view.haul === 'ready' ? 'collect' : 'rally' };
}
function withReturn(state: PowerExpedition,view: ExpeditionView): ExpeditionStep {
  if (!view.returned || view.cargo > 0) return { state: { ...state,phase: 'return' },decision: 'return' };
  const phase = view.delivered === state.targetPower ? 'complete' : view.delivered > 0 ? 'partial' : 'abandoned';
  return { state: { ...state,phase },decision: 'finish' };
}
function isTerminal(phase: ExpeditionPhase): boolean {
  return phase === 'complete' || phase === 'partial' || phase === 'abandoned';
}
function validateView(state: PowerExpedition,view: ExpeditionView): void {
  if (!Number.isSafeInteger(view.tick) || view.tick < state.lastTick) throw new Error('Invalid expedition tick');
  if (!Number.isSafeInteger(view.cargo) || view.cargo < 0 || !Number.isSafeInteger(view.delivered)
    || view.delivered < state.delivered || view.delivered+view.cargo > state.targetPower) throw new Error('Invalid expedition quantities');
}
