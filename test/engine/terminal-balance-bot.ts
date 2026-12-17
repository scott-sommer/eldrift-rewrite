import { loop as botLoop,terminals } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';

interface Row {
  tick: number;
  sourceG: number;
  sourceEnergy: number;
  targetG: number;
  targetEnergy: number;
  receipts: { time: number; resourceType: string; amount: number; description?: string }[];
}
const from = 'W0N1', to = 'E0N1';
export function loop() {
  if (Game.time === 1) {
    terminals.queue({ id: 'manual-balance-control',from,to,resource: RESOURCE_GHODIUM,quantity: 100,reserveEnergy: 5000,expiresAt: 50 });
  }
  if (Game.time === 4) {
    const state = createMemoryPort(() => Memory);
    updateState(state,'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { terminalBalanceEnabled: true } },result: undefined,
    }));
  }
  botLoop();
  const source = Game.rooms[from]!.terminal!, target = Game.rooms[to]!.terminal!;
  const memory = Memory as Memory & { terminalBalance?: Row[] };
  (memory.terminalBalance ??= []).push({ tick: Game.time,sourceG: source.store.G,sourceEnergy: source.store.energy,
    targetG: target.store.G,targetEnergy: target.store.energy,receipts: Game.market.outgoingTransactions.filter(item => item.time === Game.time-1) });
}
