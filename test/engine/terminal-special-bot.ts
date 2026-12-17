import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';

interface Row {
  tick: number;
  drainEnergy: number;
  drainU: number;
  upgradeEnergy: number;
  upgradeMineral: number;
  upgradeO: number;
  receipts: typeof Game.market.outgoingTransactions;
}

export function loop() {
  if (Game.time === 1) configure();
  botLoop();
  const drain = Game.rooms.W0N2!.terminal!, upgrade = Game.rooms.E0N1!.terminal!;
  const memory = Memory as Memory & { terminalSpecial?: Row[] };
  (memory.terminalSpecial ??= []).push({ tick: Game.time,drainEnergy: drain.store.energy,drainU: drain.store.U,
    upgradeEnergy: upgrade.store.energy,upgradeMineral: upgrade.store.XGH2O,upgradeO: upgrade.store.O,
    receipts: Game.market.outgoingTransactions.filter(item => item.time === Game.time-1) });
}
function configure() {
  const state = createMemoryPort(() => Memory);
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { terminalBalanceEnabled: true,terminalFreeReserve: 0 },
      rooms: { ...current.rooms,W0N2: { override: { terminalDrainEnabled: true } },E0N1: { override: { upgradeRoomEnabled: true } } } },result: undefined,
  }));
}
