import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import type { RuntimeConfig } from '../../config/model';
import { createKeeperAssignments,keeperActive,keeperActors } from '../../features/expeditions/keeper-assignments';
import type { KeeperAssignment } from '../../features/expeditions/keeper-assignments';
import { decideKeeperPatrol,observeKeeperFacts,keeperOwner } from '../../features/expeditions/keeper-patrol';
import type { KeeperPatrolDecision } from '../../features/expeditions/keeper-patrol';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { observeNativeIntel } from '../native-intel-observation';
import type { EmpireFeature } from '../runtime-model';
import { keeperInside,keeperShelter } from './shelter';
import type { KeeperShelter } from './shelter';
import { keeperCorridor } from './route';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Store = ReturnType<typeof createKeeperAssignments>;
const unit = (id: string) => Game.getObjectById(id as Id<Creep>);
const ownerOf = (plan: KeeperAssignment) => 'keeper-patrol:'+plan.room;

export function createNativeKeeperPatrols(state: StatePort,dispatch: Dispatch) {
  const store = createKeeperAssignments(state);
  const feature: EmpireFeature = { id: 'keeper-patrols',scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    for (const plan of store.read()) {
      if (!keeperActive(plan)) continue;
      const units = [unit(plan.attacker),unit(plan.healer)] as const;
      const shelter = keeperShelter(state,context,plan.home,plan.room,units);
      runPatrol(state,dispatch,store,plan,units,shelter);
    }
  } };
  return { feature,claim() {
    for (const plan of store.read().filter(keeperActive)) for (const id of keeperActors(plan)) {
      const creep = unit(id);
      if (creep?.my) dispatch.arbiter.claim(creep.name,ownerOf(plan));
    }
  } };
}

function runPatrol(state: StatePort,dispatch: Dispatch,store: Store,plan: KeeperAssignment,
  [attacker,healer]: readonly [Creep | null,Creep | null],shelter: KeeperShelter | undefined) {
  const decision: KeeperPatrolDecision = shelter?.home.name === plan.home
    ? patrolDecision(plan,attacker,healer,shelter.config) : { phase: 'recall' };
  const phase = completionPhase(shelter?.home.name,decision,[attacker,healer]);
  if (!store.advance(plan,Game.time,phase) || phase === 'complete' || phase === 'casualty') return;
  if (healer) heal(dispatch,ownerOf(plan),healer,attacker);
  if (shelter) executePatrol(state,dispatch,plan,[attacker,healer],shelter,decision);
}

function executePatrol(state: StatePort,dispatch: Dispatch,plan: KeeperAssignment,
  [attacker,healer]: readonly [Creep | null,Creep | null],shelter: KeeperShelter,decision: KeeperPatrolDecision) {
  if (decision.phase === 'recall') {
    transit(state,dispatch,shelter,plan,[attacker,healer],true);
  } else if (decision.phase === 'travel') {
    transit(state,dispatch,shelter,plan,[attacker,healer],false);
  } else if (attacker && healer) {
    if (decision.phase === 'rally') transit(state,dispatch,shelter,plan,[attacker,healer],false);
    actInRoom(dispatch,ownerOf(plan),plan.room,attacker,healer,decision);
  }
}

function patrolDecision(plan: KeeperAssignment,attacker: Creep | null,healer: Creep | null,config: Readonly<RuntimeConfig>): KeeperPatrolDecision {
  if (plan.phase === 'recall' || !attacker?.my || !healer?.my) return { phase: 'recall' };
  const facts = observeKeeperFacts(observeNativeIntel(plan.room),Game.time,new Set(config.allies));
  return decideKeeperPatrol(facts,{ position: attacker.pos,present: keeperInside(attacker,plan.room),
    paired: keeperInside(healer,plan.room) && healer.pos.isNearTo(attacker),combatReady: combatReady(attacker,healer),
    expiresAt: plan.expiresAt,respawnMargin: 150 });
}
function combatReady(attacker: Creep,healer: Creep) {
  return attacker.getActiveBodyparts(MOVE) > 0 && healer.getActiveBodyparts(MOVE) > 0 && healer.getActiveBodyparts(HEAL) > 0
    && attacker.getActiveBodyparts(ATTACK)+attacker.getActiveBodyparts(RANGED_ATTACK) > 0;
}
function completionPhase(home: string | undefined,decision: KeeperPatrolDecision,units: readonly (Creep | null)[]): KeeperAssignment['phase'] {
  if (decision.phase !== 'recall' || units.some(creep => creep && (!home || !keeperInside(creep,home)))) return decision.phase;
  return units.some(creep => !creep) ? 'casualty' : 'complete';
}

function transit(state: StatePort,dispatch: Dispatch,{ home,config }: KeeperShelter,plan: KeeperAssignment,
  units: readonly (Creep | null)[],retreat: boolean) {
  const room = retreat ? home.name : plan.room, owner = ownerOf(plan);
  for (const creep of units) {
    if (!creep?.my || keeperInside(creep,room)) continue;
    const route = keeperCorridor(state,home,creep.pos.roomName,room,plan.room,config,retreat);
    if (route) move(dispatch,owner,creep,{ room,x: 25,y: 25 },20,route);
  }
}

function actInRoom(dispatch: Dispatch,owner: string,room: string,attacker: Creep,healer: Creep,decision: KeeperPatrolDecision) {
  const policy = { version: 'keeper-patrol:'+room,maximumRooms: 1,allowedRooms: [room],blockedRooms: [],costs: {} };
  if (decision.phase === 'rally') {
    if (keeperInside(healer,room)) move(dispatch,owner,healer,movementPosition(attacker.pos),1,policy);
    return;
  }
  if (!('target' in decision)) return;
  const range = attacker.getActiveBodyparts(RANGED_ATTACK) ? 3 : 1;
  if (decision.phase === 'engage') attackKeeper(dispatch,owner,attacker,decision.target.id);
  if (attacker.pos.getRangeTo(decision.target.x,decision.target.y) > range && healer.fatigue === 0) {
    move(dispatch,owner,attacker,{ room,x: decision.target.x,y: decision.target.y },range,policy);
    move(dispatch,owner,healer,movementPosition(attacker.pos),1,policy);
  }
}

function attackKeeper(dispatch: Dispatch,owner: string,attacker: Creep,id: string) {
  const keeper = unit(id);
  if (keeper?.owner.username !== keeperOwner) return;
  if (attacker.getActiveBodyparts(RANGED_ATTACK) && attacker.pos.inRangeTo(keeper,3)) {
    dispatch.arbiter.issue(attacker.name,owner,['ranged-combat'],() => attacker.rangedAttack(keeper),code => code === OK);
  }
  if (attacker.getActiveBodyparts(ATTACK) && attacker.pos.isNearTo(keeper)) {
    dispatch.arbiter.issue(attacker.name,owner,['melee-combat'],() => attacker.attack(keeper),code => code === OK);
  }
}

function heal(dispatch: Dispatch,owner: string,healer: Creep,attacker: Creep | null) {
  if (!healer.getActiveBodyparts(HEAL)) return;
  const target = healer.hits < healer.hitsMax ? healer : attacker;
  if (!target || target.hits >= target.hitsMax || !healer.pos.inRangeTo(target,3)) return;
  dispatch.arbiter.issue(healer.name,owner,['heal'],() => healer.pos.isNearTo(target) || healer.id === target.id
    ? healer.heal(target) : healer.rangedHeal(target),code => code === OK);
}

function move(dispatch: Dispatch,owner: string,creep: Creep,destination: ReturnType<typeof movementPosition>,range: number,policy: RoutePolicy) {
  dispatch.activate();
  dispatch.movement.move(creep,{ owner,destination,range,policy });
}
