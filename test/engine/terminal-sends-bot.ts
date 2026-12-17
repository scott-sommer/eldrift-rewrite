import { loop as botLoop,terminals } from '../../src/main';

type Order = ReturnType<typeof terminals.inspect>;
interface Row {
  tick: number;
  first: Order;
  second: Order;
  receipts: { time: number; resourceType: string; amount: number }[];
  targetG: number;
  targetEnergy: number;
  sourceG: number;
  sourceEnergy: number;
}
interface Report { queued: boolean[]; fee: number; rows: Row[] }
const from = 'W0N1', to = 'E0N1';
export function loop() {
  const memory = Memory as Memory & { terminalSends?: Report };
  memory.terminalSends ??= setup();
  botLoop();
  const source = Game.rooms[from]!.terminal!, target = Game.rooms[to]!.terminal!;
  memory.terminalSends.rows.push({
    tick: Game.time,first: terminals.inspect('main-ghodium'),second: terminals.inspect('second-energy'),
    receipts: Game.market.outgoingTransactions.filter(item => item.time === Game.time-1),
    targetG: target.store.G,targetEnergy: target.store.energy,sourceG: source.store.G,sourceEnergy: source.store.energy,
  });
}

function setup(): Report {
  const common = { from,to,reserveEnergy: 9000,expiresAt: Game.time+30 };
  const request = { ...common,id: 'main-ghodium',resource: RESOURCE_GHODIUM,quantity: 5051 };
  const queued = [terminals.queue(request),terminals.queue({ ...common,id: 'second-energy',resource: RESOURCE_ENERGY,quantity: 100 }),
    terminals.queue(request)];
  return { queued,fee: Game.market.calcTransactionCost(4951,from,to)+2*Game.market.calcTransactionCost(100,from,to),rows: [] };
}
