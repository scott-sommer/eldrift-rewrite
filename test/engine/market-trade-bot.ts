import { loop as botLoop,terminals } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';

interface Row {
  tick: number; credits: number; energy: number; utrium: number; oxygen: number;
  transactions: typeof Game.market.outgoingTransactions;
}
const home = 'W0N1', receiver = 'W0N2';
export function loop() {
  if (Game.time === 1) configure();
  botLoop();
  const terminal = Game.rooms[home]!.terminal!;
  const memory = Memory as Memory & { marketTrade?: Row[] };
  (memory.marketTrade ??= []).push({ tick: Game.time,credits: Game.market.credits,energy: terminal.store.energy,
    utrium: terminal.store.U,oxygen: terminal.store.O,
    transactions: transactions(),
  });
}
function transactions() {
  const fresh = [...Game.market.incomingTransactions,...Game.market.outgoingTransactions]
    .filter(item => item.time === Game.time-1 && (item.to === home || item.from === home));
  return [...new Map(fresh.map(item => [item.transactionId,item])).values()];
}
function configure() {
  const state = createMemoryPort(() => Memory);
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { marketTradeEnabled: true,marketTradePrices: [{ resource: 'U',buyCeiling: 0.5 },{ resource: 'O',sellFloor: 0.4 }] },
      rooms: { ...current.rooms,[receiver]: { override: { marketTradeEnabled: false } } } },result: undefined,
  }));
  terminals.queue({ id: 'pre-market-transfer',from: home,to: receiver,resource: RESOURCE_GHODIUM,quantity: 100,reserveEnergy: 5000,expiresAt: 15 });
}
