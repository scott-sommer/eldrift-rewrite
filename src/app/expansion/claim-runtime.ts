import { activeBootstrap, expansionSpawn, handoffBootstrapWorkers, stageOverrideWorkers, isExpansionWorker, matchesBootstrap, runBootstrapWorkers } from './bootstrap-workers';
import { observePopulation } from '../../adapters/screeps/population';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createExpansionRequests } from '../../features/operator/expansion-requests';
import type { ExpansionRequest } from '../../features/operator/expansion-requests';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { EmpireFeature } from '../runtime-model';
import type { createNativeDispatch } from '../native-dispatch';
import { availableGcl, expansionController, ownsRoom, targetAvailable } from './controller';
import { createExpansionOperator } from './operator';

const prefix = 'expansion-claimer:';
const ownerFor = (target: string) => prefix + target;

export function createNativeExpansionClaims(state: StatePort,getDispatch: () => ReturnType<typeof createNativeDispatch>) {
  const requests = createExpansionRequests(state);
  const operator = createExpansionOperator(state);
  const feature: EmpireFeature = { id: 'expansion-claims',scope: 'empire',urgency: 'urgent',interval: 1,run() {
    if (Game.time % 50 === 15) operator.processClaimFlags();
    const intents = requests.read();
    cancelObsolete(state,intents);
    if (!intents.length) return;
    const units = observePopulation();
    for (const intent of intents) {
      if (intent.bootstrap || expansionController(intent)?.my) {
        bootstrap(intent,units);
        continue;
      }
      const enabled = eligible(intent);
      recruit(intent,enabled,units);
      if (!enabled) continue;
      driveClaimers(getDispatch(),intent);
      if (intent.override) stageOverrideWorkers(state,getDispatch(),intent,units);
    }
  } };

  function bootstrap(intent: ExpansionRequest,units: ReturnType<typeof observePopulation>) {
    if (expansionSpawn(intent.target)) {
      handoffBootstrapWorkers(intent);
      requests.remove(intent.home,intent.target);
      return;
    }
    if (!intent.bootstrap) requests.beginBootstrap(intent.target);
    runBootstrapWorkers(state,getDispatch(),intent,units);
  }

  function recruit(intent: ExpansionRequest,enabled: boolean,units: ReturnType<typeof observePopulation>) {
    if (!ownsRoom(intent.home)) return;
    reconcileRenewableFleet(state,{ home: intent.home,target: intent.target,desired: 1,enabled,
      owner: ownerFor(intent.target),maximum: 1,priority: 10,priorityStep: 0,body: ['claim','move'] },units,[],Game.time);
  }

  return {
    feature,
    bootstrapping: (room: string) => requests.read().some(intent => intent.target === room && intent.bootstrap && activeBootstrap(intent)),
    admit(request: SpawnRequest) {
      if (isExpansionWorker(request.owner)) return requests.read().some(intent => matchesBootstrap(request,intent));
      if (!request.owner.startsWith(prefix)) return true;
      return requests.read().some(intent => ownerFor(intent.target) === request.owner
        && intent.home === request.room && intent.target === request.home && !intent.bootstrap && eligible(intent));
    },
  };
}

function eligible(intent: ExpansionRequest) {
  return ownsRoom(intent.home) && (intent.override || availableGcl() > 0) && targetAvailable(intent);
}

function cancelObsolete(state: StatePort,intents: readonly ExpansionRequest[]) {
  for (const room of Object.values(Game.rooms).filter(view => view.controller?.my)) {
    if (state.read('spawning/' + room.name) === undefined) continue;
    const queue = createSpawnQueue(state,room.name);
    for (const request of queue.list()) {
      if (isExpansionWorker(request.owner)) {
        if (!intents.some(intent => matchesBootstrap(request,intent))) queue.cancel(request.id,request.owner);
      } else if (request.owner.startsWith(prefix)
        && !intents.some(item => item.home === room.name && !item.bootstrap && ownerFor(item.target) === request.owner)) {
        queue.cancel(request.id,request.owner);
      }
    }
  }
}

function driveClaimers(dispatch: ReturnType<typeof createNativeDispatch>,intent: ExpansionRequest) {
  dispatch.activate();
  const owner = ownerFor(intent.target), controller = expansionController(intent);
  for (const creep of Object.values(Game.creeps)) {
    if (creep.spawning || creep.memory.population?.owner !== owner || creep.memory.population.home !== intent.target) continue;
    if (controller && creep.pos.isNearTo(controller)) {
      if (availableGcl() > 0) dispatch.controllers.claim(creep,controller,owner);
      continue;
    }
    dispatch.movement.move(creep,{ owner,destination: { room: intent.target,x: intent.x,y: intent.y },range: 1,
      policy: { version: 'expansion-claim',maximumRooms: 16,blockedRooms: [],costs: {} } });
  }
}
