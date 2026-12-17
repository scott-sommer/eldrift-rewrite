import { quoteTerminalBatch } from './terminal-batch';
import type { TerminalBalanceMove,TerminalBalanceRoom,TerminalDistances,TerminalFee } from './terminal-balance';

const upgradeMinerals = ['XGH2O','GH2O','GH'] as const;
const upgradeResources = new Set<string>([...upgradeMinerals,'energy']);

export function chooseSpecialTerminalMove(rooms: readonly TerminalBalanceRoom[],distance: TerminalDistances,fee: TerminalFee) {
  const ordinary = rooms.filter(room => room.mode === undefined);
  return evacuateTerminal(rooms,ordinary,fee) ?? supplyUpgradeRoom(rooms,ordinary,distance,fee);
}

function evacuateTerminal(rooms: readonly TerminalBalanceRoom[],ordinary: readonly TerminalBalanceRoom[],fee: TerminalFee) {
  const targets = [...ordinary].sort((a,b) => a.used-b.used || a.name.localeCompare(b.name));
  for (const from of rooms.filter(room => room.mode === 'drain')) {
    const resources = Object.keys(from.stock).filter(resource => resource !== 'energy' && (from.stock[resource] ?? 0) >= 100).sort();
    for (const resource of resources.length ? resources : ['energy']) for (const to of targets) {
      const move = quote({ ...from,energyReserve: 0 },to,resource,Math.min(5000,from.stock[resource] ?? 0),0,fee);
      if (move) return move;
    }
  }
}

function supplyUpgradeRoom(rooms: readonly TerminalBalanceRoom[],ordinary: readonly TerminalBalanceRoom[],distance: TerminalDistances,fee: TerminalFee) {
  for (const room of rooms.filter(item => item.mode === 'upgrade')) {
    const peers = [...ordinary].sort((a,b) => distance(a.name,room.name)-distance(b.name,room.name) || a.name.localeCompare(b.name));
    const refill = fillUpgrade(room,peers,fee);
    if (refill) return refill;
    const exportMove = exportUpgrade(room,peers,fee);
    if (exportMove) return exportMove;
  }
}

function fillUpgrade(room: TerminalBalanceRoom,peers: readonly TerminalBalanceRoom[],fee: TerminalFee) {
  for (const resource of upgradeResources) {
    const move = fillUpgradeResource(room,peers,resource,fee);
    if (move) return move;
  }
}

function fillUpgradeResource(room: TerminalBalanceRoom,peers: readonly TerminalBalanceRoom[],resource: string,fee: TerminalFee) {
  const energy = resource === 'energy';
  const deficit = (energy ? 285000 : 2000)-(room.stock[resource] ?? 0);
  const desired = Math.min(energy ? 5000 : 500,deficit);
  const donors = energy ? peers : peers.filter(from => (from.stock[resource] ?? 0) >= 1000);
  for (const from of donors) {
    const move = quote(from,room,resource,desired,energy ? 0 : 500,fee);
    if (move) return move;
  }
}

function exportUpgrade(room: TerminalBalanceRoom,peers: readonly TerminalBalanceRoom[],fee: TerminalFee) {
  for (const resource of Object.keys(room.stock).sort()) {
    if (upgradeResources.has(resource)) continue;
    for (const to of peers) {
      const move = quote(room,to,resource,Math.min(5000,room.stock[resource] ?? 0),0,fee);
      if (move) return move;
    }
  }
}

function quote(from: TerminalBalanceRoom,to: TerminalBalanceRoom,resource: string,quantity: number,sourceFloor: number,fee: TerminalFee): TerminalBalanceMove | undefined {
  if (!from.ready) return;
  const batch = quoteTerminalBatch(quantity,{ stock: (from.stock[resource] ?? 0)-sourceFloor,energy: from.terminalEnergy-from.energyReserve,
    capacity: to.free,includesEnergy: resource === 'energy' },amount => fee(amount,from.name,to.name));
  if (batch) return { from,to,resource,quantity: batch.quantity,sourceFloor };
}
