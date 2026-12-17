import { marketResources } from '../../config/market';
import type { MarketResource } from '../../config/market';
import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import type { MarketSide,MarketTarget } from './market-policy';

export interface MarketAttempt {
  room: string; peer: string; order: string; resource: MarketResource; side: MarketSide; quantity: number; price: number; tick: number;
}
interface MarketMemory {
  targets: MarketTarget[];
  lastTick: number;
  attempt?: MarketAttempt;
  uncertain?: true;
}
const key = 'terminal-market/campaign';
const schema: StateSchema<MarketMemory> = {
  owner: 'terminal-market',version: 1,initial: () => ({ targets: [],lastTick: -1 }),migrations: {},
  valid(value): value is MarketMemory {
    if (!value || typeof value !== 'object') return false;
    const plan = value as MarketMemory;
    return validTargets(plan.targets) && Number.isSafeInteger(plan.lastTick) && plan.lastTick >= -1 && validAttempt(plan);
  },
};
function validTargets(value: MarketTarget[]) {
  return Array.isArray(value) && value.length <= marketResources.length && new Set(value.map(item => item?.resource)).size === value.length
    && value.every(item => item && marketResources.includes(item.resource) && side(item.side) && Number.isSafeInteger(item.target) && item.target >= 0);
}
function side(value: string) { return value === 'buy' || value === 'sell'; }
function validAttempt(plan: MarketMemory) {
  if (!plan.attempt) return plan.uncertain === undefined;
  const attempt = plan.attempt;
  return [attempt.room,attempt.peer,attempt.order].every(value => typeof value === 'string' && !!value)
    && marketResources.includes(attempt.resource) && side(attempt.side) && attempt.tick === plan.lastTick
    && validTerms(attempt)
    && (plan.uncertain === undefined || plan.uncertain === true);
}
function validTerms({ quantity,price }: MarketAttempt) {
  return Number.isSafeInteger(quantity) && quantity > 0 && Number.isFinite(price) && price > 0;
}
export function createMarketStore(state: StatePort) {
  const read = () => peekState(state,key,schema) ?? schema.initial();
  return {
    read,
    targets(targets: MarketTarget[]) {
      updateState(state,key,schema,current => JSON.stringify(current.targets) === JSON.stringify(targets) ? { result: undefined }
        : { data: { ...current,targets },result: undefined });
    },
    begin(attempt: MarketAttempt) {
      return updateState(state,key,schema,current => current.attempt || current.lastTick >= attempt.tick
        ? { result: false } : { data: { ...current,lastTick: attempt.tick,attempt },result: true });
    },
    settle(tick: number,uncertain: boolean) {
      return updateState(state,key,schema,current => {
        if (current.attempt?.tick !== tick) return { result: false };
        const data = { ...current };
        if (uncertain) data.uncertain = true;
        else { delete data.attempt; delete data.uncertain; }
        return { data,result: true };
      });
    },
  };
}
