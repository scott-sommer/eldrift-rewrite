import { loop as botLoop,terminals } from '../../src/main';

const from = 'W0N1', to = 'E0N1';
type LegacyMemory = Memory & {
  sendQueue?: Record<string,{ resourceType: string; amount: number; destination: string; message: string }>;
  legacyTerminal?: { statuses: string[]; receipts: typeof Game.market.outgoingTransactions; sourceG: number; targetG: number };
};

export function loop() {
  botLoop();
  const memory = Memory as LegacyMemory;
  const report = memory.legacyTerminal ??= { statuses: [],receipts: [],sourceG: 0,targetG: 0 };
  if (Game.time === 1) queueFromConsole(report);
  if (Game.time === 2) importOldQueue(memory,report);
  if (Game.time === 27) {
    report.statuses.push(String(terminals.remove('legacy-import-W0N1')));
    const preview = terminals.previewLegacySend(from);
    report.statuses.push(preview.status);
  }
  report.receipts.push(...Game.market.outgoingTransactions.filter(item => item.time === Game.time-1));
  report.sourceG = Game.rooms[from]!.terminal!.store.G;
  report.targetG = Game.rooms[to]!.terminal!.store.G;
}

function queueFromConsole(report: NonNullable<LegacyMemory['legacyTerminal']>) {
  const send = (Game as Game & { sendResources: typeof terminals.sendResources }).sendResources;
  report.statuses.push(send(from,RESOURCE_GHODIUM,100,to,'console <payload>').status);
  report.statuses.push(send(from,RESOURCE_GHODIUM,100,to,'console <payload>').status);
  report.statuses.push(send(from,RESOURCE_GHODIUM,200,to).status);
  report.statuses.push(send(from,RESOURCE_GHODIUM,100,'E9N9').status);
}

function importOldQueue(memory: LegacyMemory,report: NonNullable<LegacyMemory['legacyTerminal']>) {
  const original = { resourceType: RESOURCE_GHODIUM,amount: 200,destination: to,message: 'legacy queue' };
  memory.sendQueue = { [from]: { ...original } };
  const preview = terminals.previewLegacySend(from);
  if (preview.status !== 'ready') throw new Error('Legacy send must be importable');
  memory.sendQueue[from]!.amount = 300;
  report.statuses.push(terminals.importLegacySend(from,preview.intent).status);
  memory.sendQueue[from] = original;
  report.statuses.push(terminals.importLegacySend(from,preview.intent).status);
  report.statuses.push(terminals.importLegacySend(from,preview.intent).status);
}
