import { loop as botLoop,missions } from '../../src/main';

interface Report { launches: Record<string,string>; flagsStarted?: boolean; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { escortRun?: Report };
  const report = memory.escortRun ??= { launches: {},rows: [] };
  if (Game.time === 1) {
    new RoomPosition(10,24,'E0N1').createFlag('EscortRally');
    new RoomPosition(44,25,'W0N1').createFlag('EscortRally-decoy');
  }
  botLoop();
  const console = Game as Game & { spawnTnT: typeof missions.spawnTnT };
  if (Game.time === 2) {
    report.launches.rally = console.spawnTnT(25,'EscortRally','W0N1');
    report.launches.duplicate = console.spawnTnT(25,'EscortRally','W0N1');
  }
  const runs = missions.inspectRuns();
  const pair = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:tnt-'));
  const truck = pair.find(unit => unit.memory.population?.owner === 'mission-run:tnt-EscortRally:0');
  if (truck?.room.name === 'E0N1' && truck.pos.x === 10 && truck.pos.y === 24 && Game.time > 100 && truck.hits === truck.hitsMax) {
    missions.cancelMission('tnt-EscortRally');
  }
  const rally = runs.find(run => run.id === 'tnt-EscortRally');
  if (rally?.status === 'cancelled' && !pair.length && !report.flagsStarted) {
    report.flagsStarted = true;
    report.launches.patrol = console.spawnTnT(25,'PatrolEscort','W0N1','patrol');
    new RoomPosition(7,24,'E0N1').createFlag('PatrolEscort:1:W0N1');
    new RoomPosition(14,24,'E0N1').createFlag('PatrolEscort:2:W0N1');
  }
  const patrol = runs.find(run => run.id === 'tnt-PatrolEscort');
  if (Game.time === 260 && patrol) {
    missions.cancelMission(patrol.id);
    Game.flags['PatrolEscort:1:W0N1']?.remove();
    Game.flags['PatrolEscort:2:W0N1']?.remove();
  }
  const threat = Game.rooms.E0N1?.find(FIND_HOSTILE_CREEPS).find(unit => unit.name === 'escort-contact');
  report.rows.push({ tick: Game.time,threat: threat?.hits ?? null,runs: runs.map(run => ({ id: run.id,status: run.status,index: run.escort?.index })),
    units: pair.map(unit => ({ name: unit.name,owner: unit.memory.population!.owner,room: unit.room.name,x: unit.pos.x,y: unit.pos.y,
      hits: unit.hits,hitsMax: unit.hitsMax,fatigue: unit.fatigue })),
    solos: Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('patrol:')).length });
}
