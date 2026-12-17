import { createBoostRequests } from '../../src/features/industry/boosts/store';
import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

declare const homeDefenseRecoveryScenario: boolean | undefined;
declare const homeDefenseBoostScenario: 'funded' | 'shortage' | undefined;

export function loop() {
  const boost = typeof homeDefenseBoostScenario === 'undefined' ? undefined : homeDefenseBoostScenario;
  const room = Game.rooms.W0N1!;
  const hostiles = room.find(FIND_HOSTILE_CREEPS);
  const ally = hostiles.find(unit => unit.name === 'defense-ally');
  const recovery = typeof homeDefenseRecoveryScenario !== 'undefined' && homeDefenseRecoveryScenario;
  if (Game.time === 1) {
    new RoomPosition(19,20,room.name).createFlag('Defend:1');
    new RoomPosition(19,20,room.name).createFlag('Defend2:99');
    updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { homeDefenseEnabled: true,homeDefenseMaximumUnits: 3,homeDefenseBodyBudget: boost ? 300 : 200,
        homeDefenseBoostTier: boost ? 1 : 0,homeDefenseBoostTimeout: boost === 'shortage' ? 12 : 35,
        towerDefenseEnabled: recovery,
        allies: ally ? [ally.owner.username] : [] } },result: undefined,
    }));
  }
  if (Game.time === 110) Game.flags['Defend:1']?.remove();
  botLoop();
  const jobs = boost ? createBoostRequests(createMemoryPort(() => Memory)).read() : [];
  const row = { tick: Game.time,ally: ally?.hits,allyId: ally?.id,
    attacks: room.getEventLog().filter(event => event.event === EVENT_ATTACK),
    healing: recovery ? room.getEventLog().filter(event => event.event === EVENT_HEAL) : [],
    threat: hostiles.find(unit => unit.name === 'defense-threat')?.hits ?? null,
    flags: Object.keys(Game.flags).sort(),
    boosts: jobs.map(job => ({ name: job.request.name,status: job.status,acknowledged: job.acknowledged })),
    units: Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('home-defense:'))
      .map(unit => ({ name: unit.name,id: unit.id,x: unit.pos.x,y: unit.pos.y,hits: unit.hits,retreating: unit.memory.homeDefenderRetreat === true,owner: unit.memory.population!.owner,spawning: unit.spawning,boosts: unit.body.flatMap(part => part.boost ? [part.boost] : []) })),
  };
  const memory = Memory as Memory & { homeDefense?: (typeof row)[] };
  (memory.homeDefense ??= []).push(row);
}
