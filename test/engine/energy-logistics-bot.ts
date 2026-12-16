import { forecastRefillContention } from './refill-contention-forecast';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { forecastEnergyLogistics } from './energy-logistics-forecast';
import { loop as botLoop } from '../../src/main';
import { haulingOwner } from '../../src/app/native-logistics';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { openState, saveState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
export function loop() {
  const state = createMemoryPort(() => Memory);
  const creep = Game.creeps['hauler']!;
  const second = Game.creeps['hauler-second'];
  if (second) second.memory.population = { owner: haulingOwner('W0N1'),home: 'W0N1' };
  creep.memory.population = { owner: haulingOwner('W0N1'), home: 'W0N1' };
  const settings = openState(state, 'operator/config', operatorSchema);
  settings.empire = { logisticsEnabled: true, energyRequestsEnabled: true };
  saveState(state, 'operator/config', operatorSchema, settings);
  const structures = creep.room.find(FIND_STRUCTURES);
  const source = structures.find((item): item is StructureContainer => item.structureType === STRUCTURE_CONTAINER)!;
  const sinks = structures.filter((item): item is StructureExtension => item.structureType === STRUCTURE_EXTENSION).sort((a,b) => a.id.localeCompare(b.id));
  const sink = sinks[0]!;
  const memory = Memory as Memory & { energySupply?: number[][]; energySupplyPoses?: (ReturnType<typeof movementPosition> & { fatigue: number })[]; forecastSupply?: ReturnType<typeof forecastEnergyLogistics> };
  if (second) {
    const crew = [creep,second];
    const contention = memory as typeof memory & { refillContention?: { forecast: ReturnType<typeof forecastRefillContention>; rows: number[][] } };
    contention.refillContention ??= { forecast: forecastRefillContention(source,sinks,crew),rows: [] };
    botLoop();
    contention.refillContention.rows.push([source.store.energy,...crew.map(worker => worker.store.energy),...sinks.map(item => item.store.energy)]);
    return;
  }
  memory.forecastSupply ??= forecastEnergyLogistics(creep,source,sink);
  botLoop();
  (memory.energySupplyPoses ??= []).push({ ...movementPosition(creep.pos),fatigue: creep.fatigue });
  (memory.energySupply ??= []).push([source.store.energy, creep.store.energy, sink.store.energy]);
}
