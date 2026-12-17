import { bodyCost,partCosts } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { classifyIntelRoom } from '../../features/intel/classification';
import { createKeeperRecruitment,keeperRecruitOwner } from '../../features/expeditions/keeper-recruitment';
import type { StatePort } from '../../persistence/versioned-state';

export interface KeeperRecruitRequest {
  attacker: readonly BodyPart[];
  healer: readonly BodyPart[];
  duration: number;
  protectedEnergy: number;
  extraction?: { source: string; container: string; miner: readonly BodyPart[]; hauler: readonly BodyPart[] };
}

export function queueKeeperPatrol(state: StatePort,home: string,room: string,request: KeeperRecruitRequest) {
  const sponsor = Game.rooms[home];
  if (!sponsor?.controller?.my || !eligibleRoom(room) || !validBudget(sponsor,request)) return false;
  const { duration,protectedEnergy } = request, expiresAt = Game.time+duration;
  const owner = keeperRecruitOwner(room);
  const order = (role: string,body: readonly BodyPart[]): SpawnRequest => {
    const name = owner+':'+Game.time+':'+role;
    return { owner,name,id: name,room: home,priority: 100,readyAt: Game.time,expiresAt,body: [...body] };
  };
  const work = request.extraction;
  return createKeeperRecruitment(state).add({ home,room,expiresAt,protectedEnergy,
    orders: [order('attacker',request.attacker),order('healer',request.healer)],
    ...(work ? { extraction: { source: work.source,container: work.container,
      orders: [order('miner',work.miner),order('hauler',work.hauler)] } } : {}),
  });
}

function eligibleRoom(room: string) {
  const classification = classifyIntelRoom(room);
  return classification.keeper && !classification.center;
}

function validBudget(sponsor: Room,{ attacker,healer,duration,protectedEnergy,extraction }: KeeperRecruitRequest) {
  if (!validBody(attacker,['attack','ranged_attack']) || !validBody(healer,['heal'])) return false;
  if (extraction && !validWorkers(extraction)) return false;
  const bodies = extraction ? [attacker,healer,extraction.miner,extraction.hauler] : [attacker,healer];
  if (!Number.isSafeInteger(duration) || duration <= CREEP_SPAWN_TIME*bodies.reduce((sum,body) => sum+body.length,0)) return false;
  return Number.isSafeInteger(protectedEnergy) && protectedEnergy >= 0
    && Math.max(...bodies.map(bodyCost))+protectedEnergy <= sponsor.energyCapacityAvailable;
}

function validWorkers({ miner,hauler }: NonNullable<KeeperRecruitRequest['extraction']>) {
  return validBody(miner,['work']) && miner.includes('carry') && validBody(hauler,['carry']);
}

function validBody(body: readonly BodyPart[],roles: readonly BodyPart[]) {
  return Array.isArray(body) && body.length <= 50 && body.every(part => Object.hasOwn(partCosts,part))
    && body.includes('move') && roles.some(part => body.includes(part));
}
