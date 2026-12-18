import { createMissionOperator } from './app/missions/operator';
import { createSignOperator } from './app/signing/operator';
import { createPatrolOperator } from './app/defense/patrol-operator';
import { createExpansionOperator } from './app/expansion/operator';
import { createMemoryPort } from './adapters/screeps/memory';
import { createNativeRemoteFlags } from './app/native-remote-flags';
import { createNativeTerminalOperator } from './app/native-terminal-operator';
import { createNativeExpeditionOperator } from './app/native-expedition-operator';
import { createNativeRoomOperator } from './app/native-room-operator';
import { createNativeConstructionOperator } from './app/native-construction-operator';
import { createNativeIndustryOperator } from './app/native-industry-operator';
import { createNativeBot } from './app/native-bot';
const run = createNativeBot();

/** Screeps console: require('main').industry.boosts; state is read only when a command is invoked. */
export const industry = createNativeIndustryOperator();

export const construction = createNativeConstructionOperator();

export const rooms = createNativeRoomOperator();

export const expeditions = createNativeExpeditionOperator();

export const terminals = createNativeTerminalOperator();
export const expansion = createExpansionOperator(createMemoryPort(() => Memory));
export const defense = createPatrolOperator(createMemoryPort(() => Memory));
export const missions = createMissionOperator(createMemoryPort(() => Memory));
export const signing = createSignOperator(createMemoryPort(() => Memory));
export const remotes = createNativeRemoteFlags(createMemoryPort(() => Memory));

function installMissionCommand() {
  const console = Game as Game & { createMissionPlan?: typeof missions.createMissionPlan; spawnMission?: typeof missions.spawnMission; spawnTnT?: typeof missions.spawnTnT; scheduleAttack?: typeof missions.scheduleAttack };
  console.createMissionPlan ??= missions.createMissionPlan;
  console.spawnMission ??= missions.spawnMission;
  console.spawnTnT ??= missions.spawnTnT;
  console.scheduleAttack ??= missions.scheduleAttack;
}

function installVassalCommand() {
  (Game as Game & { processVassals?: typeof remotes.processVassals }).processVassals ??= remotes.processVassals;
}

function installConsoleCommands() {
  const console = Game as Game & { sendResources?: typeof terminals.sendResources; addReservation?: typeof remotes.addReservation; removeReservation?: typeof remotes.removeReservation; processMiningFlags?: typeof remotes.processMiningFlags };
  console.sendResources ??= terminals.sendResources;
  console.addReservation ??= remotes.addReservation;
  console.removeReservation ??= remotes.removeReservation;
  console.processMiningFlags ??= () => remotes.processMiningFlags();
}

export function loop() {
  installConsoleCommands();
  installVassalCommand();
  installMissionCommand();
  const console = Game as Game & { processPatrol?: typeof defense.processPatrol; processSignFlag?: typeof signing.processSignFlag; processClaimFlags?: typeof expansion.processClaimFlags; processBuildFlags?: typeof construction.processBuildFlags };
  console.processSignFlag ??= signing.processSignFlag;
  console.processPatrol ??= defense.processPatrol;
  console.processClaimFlags ??= expansion.processClaimFlags;
  console.processBuildFlags ??= construction.processBuildFlags;
  run();
}
