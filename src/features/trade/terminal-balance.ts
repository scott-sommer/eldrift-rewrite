export interface TerminalBalanceRoom {
  name: string;
  mode?: 'upgrade' | 'drain';
  energy: number;
  terminalEnergy: number;
  ready: boolean;
  energyReserve: number;
  free: number;
  used: number;
  minerals: number;
  stock: Readonly<Record<string,number>>;
}
export interface TerminalBalanceMove {
  from: TerminalBalanceRoom;
  to: TerminalBalanceRoom;
  resource: string;
  quantity: number;
  sourceFloor: number;
}
export type TerminalDistances = (from: string,to: string) => number;
export type TerminalFee = (quantity: number,from: string,to: string) => number;
const minimumBatch = 100;

export function chooseTerminalBalance(rooms: readonly TerminalBalanceRoom[],minerals: readonly string[],distance: TerminalDistances,fee: TerminalFee) {
  return fillMinerals(rooms,minerals,distance,fee) ?? balanceEnergy(rooms,fee) ?? drainOverflow(rooms,fee);
}

function fillMinerals(rooms: readonly TerminalBalanceRoom[],minerals: readonly string[],distance: TerminalDistances,fee: TerminalFee) {
  for (const to of rooms.filter(room => room.free >= minimumBatch)) for (const resource of minerals) {
    if ((to.stock[resource] ?? 0) >= 400) continue;
    const quantity = Math.min(500,to.free);
    const from = nearestDonor(rooms,to,resource,quantity,distance,fee);
    if (from) return { from,to,resource,quantity,sourceFloor: 500 };
  }
}

function nearestDonor(rooms: readonly TerminalBalanceRoom[],to: TerminalBalanceRoom,resource: string,quantity: number,distance: TerminalDistances,fee: TerminalFee) {
  return rooms.filter(room => room.name !== to.name && (room.stock[resource] ?? 0) >= 1000 && canFund(room,to,quantity,fee))
    .sort((a,b) => distance(a.name,to.name)-distance(b.name,to.name) || a.name.localeCompare(b.name))[0];
}

function balanceEnergy(rooms: readonly TerminalBalanceRoom[],fee: TerminalFee): TerminalBalanceMove | undefined {
  const ranked = [...rooms].sort((a,b) => a.energy-b.energy || a.name.localeCompare(b.name));
  const to = ranked.find(room => room.free >= 5000);
  if (!to) return;
  for (const from of [...ranked].reverse()) {
    const move = energyMove(from,to,fee);
    if (move) return move;
  }
}

function energyMove(from: TerminalBalanceRoom,to: TerminalBalanceRoom,fee: TerminalFee): TerminalBalanceMove | undefined {
  if (from.name === to.name || from.terminalEnergy < 10000) return;
  const floor = energyFloor(from.energy,to.energy);
  if (!floor) return;
  const homeReserve = Math.max(from.energyReserve,floor-(from.energy-from.terminalEnergy));
  if (!canFund({ ...from,energyReserve: homeReserve },to,5000,fee,5000)) return;
  return { from: { ...from,energyReserve: homeReserve },to,resource: 'energy',quantity: 5000,sourceFloor: 0 };
}

function energyFloor(source: number,sink: number) {
  if (sink < 90000 && source > 120000) return 120000;
  if (source > 350000 && source-sink > 100000) return Math.max(350000,sink+100000);
  return 0;
}

function canFund(from: TerminalBalanceRoom,to: TerminalBalanceRoom,quantity: number,fee: TerminalFee,energyCargo = 0) {
  return from.ready && from.terminalEnergy-from.energyReserve > 0
    && from.terminalEnergy-from.energyReserve >= fee(quantity,from.name,to.name)+energyCargo;
}

function drainOverflow(rooms: readonly TerminalBalanceRoom[],fee: TerminalFee) {
  const donors = rooms.filter(room => room.minerals > 230000 && room.terminalEnergy > room.energyReserve)
    .sort((a,b) => b.minerals-a.minerals || a.name.localeCompare(b.name));
  const sinks = rooms.filter(room => room.used < 210000 && room.free >= 5000)
    .sort((a,b) => a.used-b.used || a.name.localeCompare(b.name));
  for (const from of donors) {
    const to = sinks.find(room => room.name !== from.name && canFund(from,room,5000,fee));
    const resource = Object.keys(from.stock).sort().find(name => name !== 'energy' && (from.stock[name] ?? 0) > 5000);
    if (to && resource) return { from,to,resource,quantity: 5000,sourceFloor: 0 };
  }
}
