import type { SpawnRequest } from '../../capabilities/spawning/request';
import { combatPairsOf, combatRolePairs, expeditionRoles, formationHaulers, validPowerFormation } from '../../features/expeditions/power-assignments';
import type { PowerFormation } from '../../features/expeditions/power-assignments';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import { createPowerRecruitment, powerRecruitName, powerRecruitOwner } from '../../features/expeditions/power-recruitment';
import type { PowerRecruitment } from '../../features/expeditions/power-recruitment';
import type { StatePort } from '../../persistence/versioned-state';
import { previewPowerBankLaunch } from '../native-power-bank-launch';
import { measureRecruitment, recruitmentBodies } from './recruitment-travel';
import type { RecruitBodies } from './recruitment-travel';

interface RecruitRequest {
  formation: PowerFormation;
  bodies: RecruitBodies;
  returnTicks?: number;
  maximumEnergyPerPower: number;
  protectedEnergy: number;
}
type Quote = Extract<ReturnType<typeof previewPowerBankLaunch>,{ status: 'quoted' }>;

export function queuePowerBankSquad(state: StatePort,home: string,id: string,request: RecruitRequest) {
  const room = Game.rooms[home], bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!room?.controller?.my || bank?.structureType !== STRUCTURE_POWER_BANK) return refused('missing-home-or-bank');
  if (!validPowerFormation(bank.pos,request.formation)) return refused('formation');
  if (!matchingFormation(request)) return refused('roster-size');
  const depot = room.storage ?? room.terminal;
  if (!depot?.my || depot.store.getFreeCapacity(RESOURCE_POWER) < bank.power) return refused('home-depot');
  if (createPowerExpeditionStore(state,id).read()) return refused('assignment-conflict');
  return stageRecruitment(state,room,bank,depot,request);
}

function matchingFormation(request: RecruitRequest) {
  return combatPairsOf(request.formation).length === combatPairsOf(request.bodies).length
    && formationHaulers(request.formation).length === 1+(request.bodies.extraHaulers?.length ?? 0);
}

function stageRecruitment(state: StatePort,home: Room,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,request: RecruitRequest) {
  const clocks = measureRecruitment(state,bank,depot,request.formation,request.bodies);
  if ('reason' in clocks) return refused(clocks.reason ?? 'route');
  const roles = expeditionRoles(request.formation), bodies = recruitmentBodies(request.bodies);
  const pairs = combatRolePairs(combatPairsOf(request.formation).length), firstHauler = pairs.length*2;
  const launch = previewPowerBankLaunch(state,home.name,bank.id,{
    roster: roles.map((id,index) => ({ id,role: index >= firstHauler ? 'haul' : 'combat',...bodies[index]!,
      outboundTicks: clocks.outbound[index]!,returnTicks: index >= firstHauler ? Math.max(request.returnTicks ?? 0,clocks.returning[index-firstHauler]!) : 0 })),
    combatPairs: pairs,protectedEnergy: request.protectedEnergy,
    policy: { requireHaulAtRally: true,deployTogether: true,rallyTicks: 0,pickupTicks: 1,maximumEnergyPerPower: request.maximumEnergyPerPower },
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
  const bodies = recruitmentBodies(request.bodies);
  const orderFor = (role: string,index: number): SpawnRequest => {
    const birth = launch.members.find(member => member.request === 'power-preview:'+bank.id+':'+role)!.birth;
    const id = powerRecruitName(bank.id,role);
    return { id,name: id,room: home.name,owner,priority: launch.priority,readyAt: tick+birth.startAt,
      expiresAt: tick+birth.startAt+slack+1,body: bodies[index]!.body,...(bodies[index]!.boost ? { boost: bodies[index]!.boost! } : {}) };
  };
  return { bank: bank.id,home: home.name,target: bank.pos.roomName,x: bank.pos.x,y: bank.pos.y,formation: request.formation,
    protectedEnergy: request.protectedEnergy,expiresAt: tick+Math.max(...launch.members.map(member => member.birth.activeAt+(member.preparationTicks ?? 0)))+slack+1,
    orders: expeditionRoles(request.formation).map(orderFor) };
}

function refused(reason: string) { return { status: 'refused' as const,reason }; }
