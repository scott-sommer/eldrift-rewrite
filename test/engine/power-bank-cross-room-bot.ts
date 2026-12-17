import { expeditions,loop as botLoop } from '../../src/main';
type Adoption = ReturnType<typeof expeditions.adoptPowerBank>;
interface Row {
  tick: number; attacker: string | null; healer: string | null; hauler: string | null; cargo: number;
  phase: string | null; delivered: number; stored: number; bankHits: number | null; tiles: (number[] | null)[];
}
interface Report { bank: string; adoption: Adoption; rows: Row[] }

export function loop(): void {
  const memory = Memory as Memory & { crossRoomPower?: Report };
  memory.crossRoomPower ??= adopt();
  botLoop();
  if (memory.crossRoomPower) memory.crossRoomPower.rows.push(observe(memory.crossRoomPower.bank));
}

function adopt(): Report {
  const bank = Game.rooms.E0N1?.find(FIND_STRUCTURES).find(structure => structure.structureType === STRUCTURE_POWER_BANK);
  if (!bank) throw new Error('Cross-room fixture bank missing');
  const deploy = (globalThis as { powerBankDeploy?: boolean }).powerBankDeploy === true;
  return { bank: bank.id,adoption: expeditions.adoptPowerBank('W0N1',bank.id,{
    attacker: 'bank-attacker',healer: 'bank-healer',hauler: 'bank-hauler',
    ...(deploy ? { formation: { attacker: { x: 3,y: 25 },healer: { x: 3,y: 26 },hauler: { x: 5,y: 25 } } } : {}),
  }),rows: [] };
}

function observe(bank: string): Row {
  const saved = expeditions.inspectPowerExpedition(bank), hauler = Game.creeps['bank-hauler'];
  const tiles = ['bank-attacker','bank-healer','bank-hauler'].map(name => {
    const point = Game.creeps[name]?.pos;
    return point ? [point.x,point.y] : null;
  });
  const bankHits = Game.getObjectById(bank as Id<StructurePowerBank>)?.hits ?? null;
  return { tick: Game.time,tiles,bankHits,attacker: Game.creeps['bank-attacker']?.pos.roomName ?? null,
    healer: Game.creeps['bank-healer']?.pos.roomName ?? null,hauler: hauler?.pos.roomName ?? null,
    cargo: hauler?.store.getUsedCapacity(RESOURCE_POWER) ?? 0,phase: saved?.phase ?? null,
    delivered: saved?.delivered ?? 0,stored: Game.rooms.W0N1?.storage?.store.getUsedCapacity(RESOURCE_POWER) ?? 0 };
}
