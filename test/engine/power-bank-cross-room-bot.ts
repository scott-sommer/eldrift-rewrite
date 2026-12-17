import { observeBankProcessor,powerBankProcessing,prepareBankProcessor } from './power-bank-processing-observation';
import { createObservationStore } from '../../src/features/intel/observation/store';
import type { ObservationReceipt } from '../../src/features/intel/observation/model';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import type { PowerFormation } from '../../src/features/expeditions/power-assignments';
import { expeditions,loop as botLoop } from '../../src/main';
type Adoption = ReturnType<typeof expeditions.adoptPowerBank> | ReturnType<typeof expeditions.queuePowerBankSquad>;
interface Row {
  tick: number; attacker: string | null; healer: string | null; hauler: string | null; cargo: number;
  visible: boolean; witness: boolean; recruitmentActive: boolean; extraCargo: number; extraRoom: string | null; boosts: number[]; strikes: { unit: string; damage: number }[]; transfers: { unit: string; amount: number }[]; phase: string | null; delivered: number; stored: number; bankHits: number | null; tiles: (number[] | null)[];
}
interface Report { bank: string; adoption: Adoption | null; rows: Row[]; preexistingRecruits?: number; formation?: PowerFormation }

export function loop(): void {
  const state = createMemoryPort(() => Memory);
  const memory = Memory as Memory & { crossRoomPower?: Report; powerBankObserverReceipts?: ObservationReceipt[] };
  if (observerOnly() && Game.time === 1) updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { powerExpeditionsEnabled: true,powerExpeditionReserve: 100,remoteCpuBudget: 100,
      observersEnabled: true,observerAssignedRooms: ['E0N1'],observerRefreshInterval: 1000,observerCpuBudget: 30 } },
    result: undefined,
  }));
  if (Game.rooms.E0N1) memory.crossRoomPower ??= adopt();
  prepareBankProcessor();
  botLoop();
  observeBankProcessor();
  if (observerOnly()) memory.powerBankObserverReceipts = createObservationStore(state).read().receipts;
  const report = memory.crossRoomPower;
  if (!report) return;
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
    if (!observerOnly()) updateState(state,'operator/config',operatorSchema,current => ({ data: { ...current,empire: { remoteCpuBudget: 100,powerExpeditionsEnabled: automatic(),powerExpeditionReserve: 100,powerExpeditionMinimumPairs: multiCombat() ? 2 : 1,
      powerExpeditionCombatBoosts: autoBoosted(),powerExpeditionBoostTimeout: 30,
      powerExpeditionMaximumEnergyPerPower: fullHealth() ? 20 : 4,
      ...(powerBankProcessing() ? { logisticsEnabled: true,powerProcessingEnabled: true } : {}) } },result: undefined }));
    const preexistingRecruits = Object.keys(Game.creeps).filter(name => name.startsWith('power-recruit:')).length;
    if (automatic()) return { bank: bank.id,preexistingRecruits,adoption: null,rows: [] };
    return { bank: bank.id,preexistingRecruits,adoption: expeditions.queuePowerBankSquad('W0N1',bank.id,{
    formation,protectedEnergy: 100,maximumEnergyPerPower: 4,returnTicks: 25,bodies: {
      attacker: { body: boosted() ? [MOVE,MOVE,MOVE,ATTACK,ATTACK] : [MOVE,MOVE,ATTACK,ATTACK],outboundTicks: 46,
        ...(boosted() ? { boost: { required: true,timeout: 30,steps: [{ part: ATTACK,resource: RESOURCE_CATALYZED_UTRIUM_ACID,count: 2 }] } } : {}) },
      healer: { body: [MOVE,MOVE,HEAL,HEAL,HEAL],outboundTicks: 50,
        ...(boosted() ? { boost: { required: true,timeout: 30,steps: [{ part: HEAL,resource: RESOURCE_CATALYZED_LEMERGIUM_ALKALIDE,count: 3 }] } } : {}) },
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
  const roles = ['attacker','healer',...(multiCombat() ? ['attacker-2','healer-2'] : []),'hauler',...(multiHaul() ? ['hauler-2'] : [])];
  const tiles = roles.map(role => {
    const point = unit(role)?.pos;
    return point ? [point.x,point.y] : null;
  });
  const bankHits = Game.getObjectById(bank as Id<StructurePowerBank>)?.hits ?? null;
  const depot = Game.rooms.W0N1?.storage;
  const transfers = multiHaul() && depot ? depot.room.getEventLog().flatMap(event => event.event === EVENT_TRANSFER
    && event.data.targetId === depot.id && event.data.resourceType === RESOURCE_POWER ? [{ unit: event.objectId,amount: event.data.amount }] : []) : [];
  const strikes = multiCombat() || boosted() ? (Game.rooms.E0N1?.getEventLog() ?? []).flatMap(event => event.event === EVENT_ATTACK
    && event.data.targetId === bank ? [{ unit: event.objectId,damage: event.data.damage }] : []) : [];
  return { tick: Game.time,tiles,bankHits,transfers,strikes,boosts: ['attacker','healer'].map(role => unit(role)?.body.filter(part => part.boost).length ?? 0),visible: !!Game.rooms.E0N1,witness: !!Game.creeps['bank-witness'],
    recruitmentActive: !!expeditions.inspectPowerRecruitment(bank),extraCargo: unit('hauler-2')?.store.getUsedCapacity(RESOURCE_POWER) ?? 0,
    extraRoom: unit('hauler-2')?.pos.roomName ?? null,attacker: unit('attacker')?.pos.roomName ?? null,
    healer: unit('healer')?.pos.roomName ?? null,hauler: hauler?.pos.roomName ?? null,
    cargo: hauler?.store.getUsedCapacity(RESOURCE_POWER) ?? 0,phase: saved?.phase ?? null,
    delivered: saved?.delivered ?? 0,stored: Game.rooms.W0N1?.storage?.store.getUsedCapacity(RESOURCE_POWER) ?? 0 };
}

function recruiting() { return (globalThis as { powerBankRecruit?: boolean }).powerBankRecruit === true; }

function automatic() { return (globalThis as { powerBankAuto?: boolean }).powerBankAuto === true; }

function observerOnly() { return (globalThis as { powerBankVision?: boolean }).powerBankVision === true; }

function multiHaul() { return (globalThis as { powerBankMulti?: boolean }).powerBankMulti === true; }

function multiCombat() { return (globalThis as { powerBankPairs?: boolean }).powerBankPairs === true; }

function boosted() { return (globalThis as { powerBankBoosted?: boolean }).powerBankBoosted === true; }

function autoBoosted() { return (globalThis as { powerBankAutoBoosted?: boolean }).powerBankAutoBoosted === true; }

function fullHealth() { return (globalThis as { powerBankFullHealth?: boolean }).powerBankFullHealth === true; }
