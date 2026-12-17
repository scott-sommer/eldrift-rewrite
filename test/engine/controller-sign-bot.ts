import { loop as botLoop,signing } from '../../src/main';

interface SignRun { rows: unknown[]; intake?: string; repeat?: string }

export function loop() {
  const home = 'W0N1',target = 'E0N1';
  const controller = Game.rooms[target]!.controller!;
  const memory = Memory as Memory & { signRun?: SignRun };
  const run = memory.signRun ??= { rows: [] };
  if (Game.time === 1) controller.pos.createFlag('Sign:W0N1');
  if (Game.time === 2) controller.pos.createFlag('Sign');
  botLoop();
  const console = Game as Game & { processSignFlag: typeof signing.processSignFlag };
  if (Game.time === 1) run.intake = console.processSignFlag(home);
  if (Game.time === 3) run.intake = [run.intake,console.processSignFlag(home)].join(',');
  if (Game.time === 8) Game.flags.Sign?.remove();
  if (Game.time === 60) controller.pos.createFlag('Sign');
  if (Game.time === 62) run.repeat = console.processSignFlag(home,'A second signature');
  const unit = Object.values(Game.creeps).find(creep => creep.memory.population?.owner === 'controller-sign:' + home + ':' + target);
  run.rows.push({ tick: Game.time,signature: controller.sign ?? null,requests: signing.inspectSigns(),
    flags: Object.keys(Game.flags).sort(),
    unit: unit && { room: unit.room.name,x: unit.pos.x,spawning: unit.spawning } });
}
