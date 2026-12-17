import { createIntelStore } from '../../src/features/intel/store';
import { workOwner } from '../../src/features/work/identity';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';
import { expansion, loop as botLoop } from '../../src/main';

declare const automaticExpansionScenario: boolean | undefined;
declare const expansionOverrideScenario: boolean | undefined;
declare const newSpawnScenario: boolean | undefined;
declare const expansionBootstrapScenario: boolean | undefined;

export function loop() {
  const automatic = typeof automaticExpansionScenario !== 'undefined' && automaticExpansionScenario;
  const home = 'W0N1', target = automatic ? 'W1N1' : 'E0N1', controller = Game.rooms[target]!.controller!;
  const bootstrap = typeof expansionBootstrapScenario !== 'undefined' && expansionBootstrapScenario;
  const override = typeof expansionOverrideScenario !== 'undefined' && expansionOverrideScenario;
  const newSpawn = typeof newSpawnScenario !== 'undefined' && newSpawnScenario;
  if (Game.time === 1) initializeScenario(controller,automatic,bootstrap || newSpawn,override,newSpawn);
  botLoop();
  if (automatic && Game.time % 50 === 15) observeAutomaticInputs(home,target);
  const row = {
    tick: Game.time,gcl: Game.gcl.level,owned: !!controller.my,
    sponsorOwned: !!Game.rooms[home]?.controller?.my,
    flags: Object.keys(Game.flags).sort(),
    requests: expansion.inspectClaims(),
    units: Object.values(Game.creeps).filter(creep => creep.memory.population?.owner === 'expansion-claimer:' + target)
      .map(creep => ({ name: creep.name,spawning: creep.spawning,room: creep.room.name })),
  };
  if (bootstrap || newSpawn) observeBootstrap(target);
  if (override || newSpawn) observeLegacyExpansion(target);
  if (bootstrap && Game.time > 85) return;
  const memory = Memory as Memory & { expansionClaim?: (typeof row)[] };
  (memory.expansionClaim ??= []).push(row);
}

function initializeScenario(controller: StructureController,automatic: boolean,bootstrap: boolean,override: boolean,newSpawn: boolean) {
  if (automatic) {
    updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { expansionAutomaticEnabled: true,expansionSearchDepth: 2,expansionSearchCpuBudget: 100,
        intelEnabled: true,intelCaptureInterval: 1,intelCaptureCpuBudget: 100,backgroundCpuFraction: 1 } },result: undefined,
    }));
    return;
  }
  if (bootstrap) configureBootstrap();
  if (newSpawn) {
    new RoomPosition(12,12,controller.pos.roomName).createFlag('NewSpawn:W0N1');
    return;
  }
  if (override) {
    controller.pos.createFlag('CreateRoom:W0N1:OverrideClaim');
    return;
  }
  controller.pos.createFlag('CreateRoom:W0N1:AutoExpand:E0N1');
  new RoomPosition(8,20,controller.pos.roomName).createFlag('CreateRoom:W0N1:OverrideClaim');
}

function configureBootstrap() {
  updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
    data: { ...current,rooms: { E0N1: { override: { layoutStrategy: 'stamps',planningCpuBudget: 100,
      planningAnchorLimit: 1,planningCandidateAttempts: 1000,planningEvaluationSteps: 20,planningSearches: 4,
      backgroundCpuFraction: 1,constructionCpuBudget: 100,constructionRoomSites: 1 } } } },result: undefined,
  }));
}

interface BootstrapReport {
  admitted?: number;
  site?: { id: string; x: number; y: number; tick: number };
  completed?: { x: number; y: number; tick: number };
  workers: string[];
  handoff?: string[];
  maximumProgress: number;
  active: number;
}

function observeBootstrap(roomName: string) {
  const memory = Memory as Memory & { expansionBootstrap?: BootstrapReport };
  const report = memory.expansionBootstrap ??= { workers: [],maximumProgress: 0,active: 0 };
  report.active = expansion.inspectBootstrap().length;
  if (report.active) report.admitted ??= Game.time;
  const site = Game.rooms[roomName]!.find(FIND_MY_CONSTRUCTION_SITES).find(item => item.structureType === STRUCTURE_SPAWN);
  if (site) {
    report.site ??= { id: site.id,x: site.pos.x,y: site.pos.y,tick: Game.time };
    report.maximumProgress = Math.max(report.maximumProgress,site.progress);
  }
  const spawn = Object.values(Game.spawns).find(item => item.pos.roomName === roomName);
  if (spawn && !report.completed) {
    report.completed = { x: spawn.pos.x,y: spawn.pos.y,tick: Game.time };
    report.handoff = report.workers.filter(name => Game.creeps[name]?.memory.population?.owner === workOwner(roomName,'builder'));
  }
  for (const creep of Object.values(Game.creeps)) {
    if (creep.memory.population?.owner !== 'expansion-worker:' + roomName || report.workers.includes(creep.name)) continue;
    report.workers.push(creep.name);
  }
}

function observeAutomaticInputs(home: string,target: string) {
  const memory = Memory as Memory & { automaticInputs?: unknown[] };
  const state = createMemoryPort(() => Memory);
  (memory.automaticInputs ??= []).push({ tick: Game.time,capacity: Game.rooms[home]?.energyCapacityAvailable,
    exits: Game.map.describeExits(home),status: Game.map.getRoomStatus(target),
    intel: createIntelStore(state).peek(target,Game.time) });
}

function observeLegacyExpansion(room: string) {
  const memory = Memory as Memory & { legacyExpansion?: unknown[] };
  (memory.legacyExpansion ??= []).push({ tick: Game.time,gcl: Game.gcl.level,
    bootstrap: expansion.inspectBootstrap(),workers: Object.values(Game.creeps)
      .filter(creep => creep.memory.population?.owner === 'expansion-worker:' + room)
      .map(creep => ({ name: creep.name,room: creep.room.name,spawning: creep.spawning })),
    owned: !!Game.rooms[room]?.controller?.my,
  });
}
