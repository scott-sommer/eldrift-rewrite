const mission = require('mission');
const formations = require('formations');
const commands = require('consoleCommands');

const home = 'W0N1';
const squad = 'rollback-squad';
const route = 'rollback-route';
const names = ['rollback-demolition','rollback-healer'];

module.exports.loop = function () {
  formations.initialize();
  if (Game.time === 1) {
    new RoomPosition(36,20,home).createFlag('Miss:' + route + ':0:Rally');
    new RoomPosition(42,20,home).createFlag('Miss:' + route + ':1:Form:dh:1:fpos');
    return;
  }
  if (!Memory.rollbackFixture) {
    Memory.rollbackFixture = { initialized: Game.time,legacyTicks: [] };
    Memory.spawnAdmin = { nextId: 1 };
    Memory.spawnTasks = [];
    for (const [index,name] of names.entries()) {
      Object.assign(Game.creeps[name].memory,{ missionId: squad,homeRoom: home,role: index === 0 ? 'D' : 'H' });
    }
    commands.setUp();
    Game.createMissionPlan(route);
    Game.spawnMission(route,squad,{ rooms: [home],priority: 20,boostLevel: 0 });
    Game.scheduleAttack(__ROLLBACK_WAVE_DELAY__,route,'rollback-wave',20,[home],0,50);
    Memory.__rollbackSentinel = { preserve: ['legacy',0,false] };
  }
  if (Memory.missionSchedules['rollback-wave'].wave > 0) require('controller').evaluateScheduledAttacksForRehearsal();
  mission.runMissions();
  Memory.rollbackFixture.legacyTicks.push(Game.time);
};
