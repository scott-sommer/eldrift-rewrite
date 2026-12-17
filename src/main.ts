import { createNativeTerminalOperator } from './app/native-terminal-operator';
import { createNativeExpeditionOperator } from './app/native-expedition-operator';
import { createNativeRoomOperator } from './app/native-room-operator';
import { createNativeConstructionOperator } from './app/native-construction-operator';
import { createNativeIndustryOperator } from './app/native-industry-operator';
import { createNativeBot } from './app/native-bot';
export const loop = createNativeBot();

/** Screeps console: require('main').industry.boosts; state is read only when a command is invoked. */
export const industry = createNativeIndustryOperator();

export const construction = createNativeConstructionOperator();

export const rooms = createNativeRoomOperator();

export const expeditions = createNativeExpeditionOperator();

export const terminals = createNativeTerminalOperator();
