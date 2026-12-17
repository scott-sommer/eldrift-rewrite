import type { RuntimeConfig } from '../../config/model';
import { classifyIntelRoom } from '../../features/intel/classification';
import { createKeeperAssignments } from '../../features/expeditions/keeper-assignments';
import { observeKeeperFacts } from '../../features/expeditions/keeper-patrol';
import { actorsOf, createPowerAssignments } from '../../features/expeditions/power-assignments';
import type { StatePort } from '../../persistence/versioned-state';
import { observeNativeIntel } from '../native-intel-observation';
import { keeperCorridor } from './route';

export function adoptKeeperPatrol(state: StatePort,homeName: string,target: string,attackerName: string,healerName: string,
  duration: number,config: Readonly<RuntimeConfig>) {
  const home = Game.rooms[homeName];
  if (!home?.controller?.my || !validDestination(target,duration)) return false;
  const attacker = Game.creeps[attackerName], healer = Game.creeps[healerName];
  if (!available(attacker) || !available(healer) || !readyPair(attacker,healer,homeName,target)) return false;
  if (!admitRoute(state,home,target,attacker,config)) return false;
  const used = new Set(createPowerAssignments(state).read().flatMap(actorsOf));
  if (used.has(attacker.id) || used.has(healer.id)) return false;
  const expiresAt = Game.time+Math.min(duration,attacker.ticksToLive!,healer.ticksToLive!);
  return createKeeperAssignments(state).add({ home: homeName,room: target,attacker: attacker.id,healer: healer.id,
    expiresAt,lastTick: Game.time-1,phase: 'travel' });
}

function validDestination(target: string,duration: number) {
  const classification = classifyIntelRoom(target);
  return classification.keeper && !classification.center && Number.isSafeInteger(duration) && duration >= 1;
}

function admitRoute(state: StatePort,home: Room,target: string,attacker: Creep,config: Readonly<RuntimeConfig>) {
  const facts = observeKeeperFacts(observeNativeIntel(target),Game.time,new Set(config.allies));
  return facts.visible && !facts.foreignThreat && facts.lairs.length > 0
    && !!keeperCorridor(state,home,attacker.pos.roomName,target,target,config);
}

function available(creep: Creep | undefined): creep is Creep {
  return !!creep?.my && !creep.spawning && creep.getActiveBodyparts(MOVE) > 0 && (creep.ticksToLive ?? 0) > 0;
}

function readyPair(attacker: Creep,healer: Creep,home: string,target: string): boolean {
  return attacker.id !== healer.id && [home,target].includes(attacker.pos.roomName) && attacker.pos.roomName === healer.pos.roomName
    && attacker.getActiveBodyparts(ATTACK)+attacker.getActiveBodyparts(RANGED_ATTACK) > 0 && healer.getActiveBodyparts(HEAL) > 0;
}
