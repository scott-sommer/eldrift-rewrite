import { minimumTerminalBatch } from './terminal-orders';

export interface TerminalAvailability { stock: number; energy: number; capacity: number; includesEnergy: boolean }
export function quoteTerminalBatch(remaining: number,available: TerminalAvailability,cost: (quantity: number) => number) {
  let lower = minimumTerminalBatch, upper = Math.min(5000,remaining,available.stock,available.capacity), best = 0;
  if (upper < remaining && remaining-upper < minimumTerminalBatch) upper = remaining-minimumTerminalBatch;
  while (lower <= upper) {
    const quantity = Math.floor((lower+upper)/2);
    const spend = cost(quantity)+(available.includesEnergy ? quantity : 0);
    if (spend <= available.energy) {
      best = quantity;
      lower = quantity+1;
    } else upper = quantity-1;
  }
  if (best && best < remaining && remaining-best < minimumTerminalBatch) best = remaining-minimumTerminalBatch;
  return best >= minimumTerminalBatch ? { quantity: best,fee: cost(best) } : undefined;
}
