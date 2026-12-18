import { loop as botLoop,missions } from '../../src/main';

export function loop() {
  const base = new RoomPosition(20,22,'W0N1');
  if (Game.time === 1) {
    for (const tail of ['0:Rally','1:Form:dh:3:fpos','1:Tar:gate','2:Train:dh','3:Portal','4:Claim','5:Hunt:W0N1,E0N1:all','6:Sign']) {
      base.createFlag('Miss:local:' + tail);
    }
    base.createFlag('Miss:locale:0:Unsupported');
  }
  botLoop();
  const console = Game as Game & { createMissionPlan: typeof missions.createMissionPlan };
  const memory = Memory as Memory & { missionPlanRun?: { results: string[]; plans?: unknown; flags?: string[]; imported?: string } };
  const run = memory.missionPlanRun ??= { results: [] };
  if (Game.time === 2 || Game.time === 3 || Game.time === 6) run.results.push(console.createMissionPlan('local').status);
  if (Game.time === 4) base.createFlag('Miss:local:1:Claim');
  if (Game.time === 7) {
    for (const flag of Object.values(Game.flags)) flag.remove();
  }
  if (Game.time === 3) {
    const pos = { roomName: base.roomName,x: base.x,y: base.y };
    const legacy = { type: 0,stages: [{ type: 0,options: { pos,range: 2 },
      passCriteria: { type: 0,options: { pos,range: 4 } } }] };
    run.imported = missions.importLegacyPlan('imported',legacy).status;
  }
  run.plans = missions.inspectPlans();
  run.flags = Object.keys(Game.flags).sort();
}
