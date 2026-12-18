import { loop as botLoop,missions } from '../../src/main';

interface Report { launch?: string; protectedLaunch?: string; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { siegeRun?: Report };
  const report = memory.siegeRun ??= { rows: [] };
  if (Game.time === 1) {
    new RoomPosition(8,24,'E0N1').createFlag('Miss:siege:0:Form:dh:1');
    new RoomPosition(13,24,'E0N1').createFlag('Miss:siege:0:Tar:first-wall');
    new RoomPosition(16,24,'E0N1').createFlag('Miss:siege:1:Train:dh');
    new RoomPosition(20,24,'E0N1').createFlag('Miss:siege:1:Tar:second-wall');
    new RoomPosition(20,22,'W0N1').createFlag('Miss:protected:0:Form:dh:1');
    new RoomPosition(21,22,'W0N1').createFlag('Miss:protected:0:Tar:own-store');
  }
  botLoop();
  if (Game.time === 2) {
    missions.createMissionPlan('siege');
    missions.createMissionPlan('protected');
    report.launch = missions.spawnMission('siege','siege',{ rooms: ['W0N1'] });
  }
  const runs = missions.inspectRuns();
  if (!report.protectedLaunch && runs.some(run => run.id === 'siege' && run.status === 'completed')) {
    report.protectedLaunch = missions.spawnMission('protected','protected',{ rooms: ['W0N1'] });
  }
  const view = Game.rooms.E0N1;
  const first = wallHits(view,13), second = wallHits(view,20), decoy = wallHits(view,22);
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('mission-run:'));
  report.rows.push({ tick: Game.time,first,second,decoy,storage: Game.rooms.W0N1?.storage?.hits,
    runs: runs.map(run => ({ id: run.id,status: run.status,phase: run.progress.phase,siege: run.siege,failure: run.failure })),
    units: units.map(unit => ({ name: unit.name,room: unit.room.name,x: unit.pos.x,y: unit.pos.y,owner: unit.memory.population!.owner })) });
}
function wallHits(view: Room | undefined,x: number) {
  return view?.lookForAt(LOOK_STRUCTURES,x,24).find(item => item.structureType === STRUCTURE_WALL)?.hits ?? null;
}
