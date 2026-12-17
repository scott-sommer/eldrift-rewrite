import type { NativeBotOptions } from '../../src/app/native-bot';
import type { RemoteStartupProbe } from '../../src/app/remotes/startup/model';

interface TimingMemory extends Memory { pipelineCourierTiming?: boolean }
const first = 165, last = 285;
type Movement = Parameters<NonNullable<NativeBotOptions['observeMovement']>>[0];
interface TimingFrame {
  tick: number;
  budget: { phase: string; cpu: number }[];
  traffic?: Movement;
  deniedUnits?: { unit: string; name: string; room: string; x: number; y: number }[];
}
let frame: TimingFrame | undefined;
function current(): TimingFrame | undefined {
  if (!(Memory as TimingMemory).pipelineCourierTiming || Game.time < first || Game.time > last) return undefined;
  if (frame?.tick !== Game.time) frame = { tick: Game.time,budget: [] };
  return frame;
}

export const observeCourierBudget: RemoteStartupProbe = (profile,phase) => {
  if (profile.kind !== 'courier' || !/^actor:/.test(phase) || !/:(denied|yield|deferred)$/.test(phase)) return;
  const evidence = current();
  if (evidence && evidence.budget.length < 24) evidence.budget.push({ phase,cpu: Game.cpu.getUsed() });
};

export function observeCourierTraffic(batch: Movement): void {
  const evidence = current();
  if (!evidence) return;
  evidence.traffic = batch;
  const conflicts = batch.resolution.denied.filter(entry => entry.reason === 'destination-conflict');
  if (conflicts.length) evidence.deniedUnits = conflicts.flatMap(({ unit }) => {
    const creep = Game.getObjectById(unit as Id<Creep>);
    return creep ? [{ unit,name: creep.name,room: creep.pos.roomName,x: creep.pos.x,y: creep.pos.y }] : [];
  });
}

export function courierTimingFrame(): TimingFrame | undefined { return current(); }
