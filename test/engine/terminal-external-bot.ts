import { loop as botLoop,terminals } from '../../src/main';

interface Row {
  tick: number; owner: string; sent: number; sourceG: number; destinationG: number;
  receipts: typeof Game.market.outgoingTransactions;
}
interface Report { statuses: (string | boolean)[]; rows: Row[] }
const from = 'W0N1', to = 'E0N1';

export function loop() {
  botLoop();
  const memory = Memory as Memory & { externalTerminal?: Report };
  const report = memory.externalTerminal ??= { statuses: setup(),rows: [] };
  const source = Game.rooms[from]!.terminal!, destination = Game.rooms[to]!.terminal!;
  report.rows.push({ tick: Game.time,owner: destination.owner.username,sent: terminals.inspect('external-delayed')?.sent ?? 0,
    sourceG: source.store.G,destinationG: destination.store.G,
    receipts: Game.market.outgoingTransactions.filter(item => item.time === Game.time-1) });
}
function setup() {
  const send = (Game as Game & { sendResources: typeof terminals.sendResources }).sendResources;
  const queued = send(from,RESOURCE_GHODIUM,100,to,'external shipment');
  const request = { id: 'external-delayed',from,to,resource: RESOURCE_GHODIUM,quantity: 200,reserveEnergy: 5000,expiresAt: 28 };
  return [queued.status,terminals.queueExternal(request,'terminal-recipient'),
    terminals.queueExternal({ ...request,id: 'wrong-recipient' },'terminal-successor'),
    terminals.queue({ ...request,id: 'owned-only' })];
}
