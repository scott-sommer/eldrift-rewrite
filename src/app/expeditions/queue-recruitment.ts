import type { BodyPart } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { validPowerFormation } from '../../features/expeditions/power-assignments';
import type { PowerFormation } from '../../features/expeditions/power-assignments';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import { createPowerRecruitment, powerRecruitName, powerRecruitOwner } from '../../features/expeditions/power-recruitment';
import type { PowerRecruitment } from '../../features/expeditions/power-recruitment';
import type { StatePort } from '../../persistence/versioned-state';
import { previewPowerBankLaunch } from '../native-power-bank-launch';
import { powerCorridor, powerReturnRoute } from './return-route';

type Role = 'attacker' | 'healer' | 'hauler';
interface RecruitBody { body: readonly BodyPart[]; outboundTicks: number }
interface RecruitRequest {
  formation: PowerFormation;
  bodies: Record<Role,RecruitBody>;
  returnTicks: number;
  maximumEnergyPerPower: number;
  protectedEnergy: number;
}
const roles = ['attacker','healer','hauler'] as const;
type Quote = Extract<ReturnType<typeof previewPowerBankLaunch>,{ status: 'quoted' }>;

export function queuePowerBankSquad(state: StatePort,home: string,id: string,request: RecruitRequest) {
  const room = Game.rooms[home], bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!room?.controller?.my || bank?.structureType !== STRUCTURE_POWER_BANK) return refused('missing-home-or-bank');
  if (!validPowerFormation(bank.pos,request.formation)) return refused('formation');
  const depot = room.storage ?? room.terminal;
  if (!depot?.my || depot.store.getFreeCapacity(RESOURCE_POWER) < bank.power) return refused('home-depot');
  if (createPowerExpeditionStore(state,id).read()) return refused('assignment-conflict');
  if (!admittedCorridors(state,room,bank.pos.roomName)) return refused('corridor');
  return stageRecruitment(state,room,bank,request);
}

function admittedCorridors(state: StatePort,home: Room,target: string): boolean {
  return !!powerCorridor(state,home,home.name,target) && !!powerReturnRoute(state,home,target,false);
}

function stageRecruitment(state: StatePort,home: Room,bank: StructurePowerBank,request: RecruitRequest) {
  const launch = previewPowerBankLaunch(state,home.name,bank.id,{
    roster: roles.map(id => ({ id,role: id === 'hauler' ? 'haul' : 'combat',...request.bodies[id],
      returnTicks: id === 'hauler' ? request.returnTicks : 0 })),
    combatPairs: [{ attacker: 'attacker',healer: 'healer' }],protectedEnergy: request.protectedEnergy,
    policy: { rallyTicks: 0,pickupTicks: 1,maximumEnergyPerPower: request.maximumEnergyPerPower },
  });
  if (launch.status !== 'quoted') return launch;
  const plan = buildRecruitment(home,bank,request,launch);
  if (plan.orders.some(order => Game.creeps[order.name])) return refused('occupied-name');
  return createPowerRecruitment(state).add(plan) ? { status: 'queued' as const,quote: launch.quote,expiresAt: plan.expiresAt }
    : refused('assignment-conflict');
}

function buildRecruitment(home: Room,bank: StructurePowerBank,request: RecruitRequest,launch: Quote): PowerRecruitment {
  const tick = launch.observedAt, owner = powerRecruitOwner(bank.id);
  const slack = Math.min(25,tick+bank.ticksToDecay-launch.quote.brokenAt-1);
  const orderFor = (role: Role): SpawnRequest => {
    const birth = launch.members.find(member => member.request === 'power-preview:'+bank.id+':'+role)!.birth;
    const id = powerRecruitName(bank.id,role);
    return { id,name: id,room: home.name,owner,priority: launch.priority,readyAt: tick+birth.startAt,
      expiresAt: tick+birth.startAt+slack+1,body: request.bodies[role].body };
  };
  return { bank: bank.id,home: home.name,target: bank.pos.roomName,x: bank.pos.x,y: bank.pos.y,formation: request.formation,
    protectedEnergy: request.protectedEnergy,expiresAt: tick+Math.max(...launch.members.map(member => member.birth.activeAt))+slack+1,
    orders: [orderFor('attacker'),orderFor('healer'),orderFor('hauler')] };
}

function refused(reason: string) { return { status: 'refused' as const,reason }; }
