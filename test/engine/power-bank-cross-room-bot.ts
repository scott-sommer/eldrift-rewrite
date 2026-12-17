import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import type { PowerFormation } from '../../src/features/expeditions/power-assignments';
import { expeditions,loop as botLoop } from '../../src/main';
type Adoption = ReturnType<typeof expeditions.adoptPowerBank> | ReturnType<typeof expeditions.queuePowerBankSquad>;
interface Row {
  tick: number; attacker: string | null; healer: string | null; hauler: string | null; cargo: number;
  phase: string | null; delivered: number; stored: number; bankHits: number | null; tiles: (number[] | null)[];
}
interface Report { bank: string; adoption: Adoption | null; rows: Row[]; preexistingRecruits?: number; formation?: PowerFormation }

export function loop(): void {
  const memory = Memory as Memory & { crossRoomPower?: Report };
  memory.crossRoomPower ??= adopt();
  botLoop();
  const report = memory.crossRoomPower;
  if (!report.formation) {
    const recruitment = expeditions.inspectPowerRecruitment(report.bank);
    if (recruitment) report.formation = recruitment.formation;
  }
  report.rows.push(observe(report.bank));
}

function adopt(): Report {
  const bank = Game.rooms.E0N1?.find(FIND_STRUCTURES).find(structure => structure.structureType === STRUCTURE_POWER_BANK);
  if (!bank) throw new Error('Cross-room fixture bank missing');
  const deploy = (globalThis as { powerBankDeploy?: boolean }).powerBankDeploy === true;
  const formation = { attacker: { x: 3,y: 25 },healer: { x: 3,y: 26 },hauler: { x: 5,y: 25 } };
  if (recruiting()) {
    const state = createMemoryPort(() => Memory);
    updateState(state,'operator/config',operatorSchema,current => ({ data: { ...current,empire: { remoteCpuBudget: 100,powerExpeditionsEnabled: automatic(),powerExpeditionReserve: 100 } },result: undefined }));
    const preexistingRecruits = Object.keys(Game.creeps).filter(name => name.startsWith('power-recruit:')).length;
    if (automatic()) return { bank: bank.id,preexistingRecruits,adoption: null,rows: [] };
    return { bank: bank.id,preexistingRecruits,adoption: expeditions.queuePowerBankSquad('W0N1',bank.id,{
    formation,protectedEnergy: 100,maximumEnergyPerPower: 4,returnTicks: 25,bodies: {
      attacker: { body: [MOVE,MOVE,ATTACK,ATTACK],outboundTicks: 46 },
      healer: { body: [MOVE,MOVE,HEAL,HEAL,HEAL],outboundTicks: 50 },
      hauler: { body: [...Array<'carry'>(15).fill(CARRY),...Array<'move'>(15).fill(MOVE)],outboundTicks: 45 },
    },
  }),rows: [] };
  }
  return { bank: bank.id,adoption: expeditions.adoptPowerBank('W0N1',bank.id,{
    attacker: 'bank-attacker',healer: 'bank-healer',hauler: 'bank-hauler',
    ...(deploy ? { formation } : {}),
  }),rows: [] };
}

function observe(bank: string): Row {
  const saved = expeditions.inspectPowerExpedition(bank);
  const unit = (role: string) => Game.creeps[recruiting() ? 'power-recruit:'+bank+':'+role : 'bank-'+role];
  const hauler = unit('hauler');
  const tiles = ['attacker','healer','hauler'].map(role => {
    const point = unit(role)?.pos;
    return point ? [point.x,point.y] : null;
  });
  const bankHits = Game.getObjectById(bank as Id<StructurePowerBank>)?.hits ?? null;
  return { tick: Game.time,tiles,bankHits,attacker: unit('attacker')?.pos.roomName ?? null,
    healer: unit('healer')?.pos.roomName ?? null,hauler: hauler?.pos.roomName ?? null,
    cargo: hauler?.store.getUsedCapacity(RESOURCE_POWER) ?? 0,phase: saved?.phase ?? null,
    delivered: saved?.delivered ?? 0,stored: Game.rooms.W0N1?.storage?.store.getUsedCapacity(RESOURCE_POWER) ?? 0 };
}

function recruiting() { return (globalThis as { powerBankRecruit?: boolean }).powerBankRecruit === true; }

function automatic() { return (globalThis as { powerBankAuto?: boolean }).powerBankAuto === true; }
