import type { NativeBotOptions } from '../../src/app/native-bot';
import type { RemoteStartupProbe } from '../../src/app/remotes/startup/model';

export interface CourierTimingMemory extends Memory { pipelineCourierTiming?: readonly [number,number] }
type MovementObserver = NonNullable<NativeBotOptions['observeMovement']>;
type Movement = Parameters<MovementObserver>[0];
type SubmittedLookup = Parameters<MovementObserver>[1];
interface TimingFrame {
  tick: number;
  budget: { phase: string; cpu: number }[];
  slices?: { start: number; deadline: number; home?: string }[];
  actors?: { phase: string; cpu: number }[];
  courierSteps?: { phase: string; cpu: number }[];
  paths?: Parameters<NonNullable<NativeBotOptions['observeMovementPath']>>[0][];
  traffic?: Movement;
  deniedUnits?: { unit: string; name: string; room: string; x: number; y: number; request?: ReturnType<SubmittedLookup> }[];
}
let frame: TimingFrame | undefined;
function current(): TimingFrame | undefined {
  const window = (Memory as CourierTimingMemory).pipelineCourierTiming;
  if (!window || Game.time < window[0] || Game.time > window[1]) return undefined;
  if (frame?.tick !== Game.time) frame = { tick: Game.time,budget: [] };
  return frame;
}

export const observeCourierBudget: RemoteStartupProbe = (profile,phase) => {
  if (!phase.startsWith('actor:')) return;
  const evidence = current();
  if (!evidence) return;
  if (/^actor:[^:]+:(begin|execute|cycle|done|yield|deferred)$/.test(phase)) {
    const actors = evidence.actors ??= [];
    if (actors.length < 32) actors.push({ phase,cpu: Game.cpu.getUsed() });
  }
  if (profile.kind !== 'courier') return;
  if (/^actor:[^:]+:transport:[^:]+:(begin|end)$/.test(phase)) {
    const steps = evidence.courierSteps ??= [];
    if (steps.length < 64) steps.push({ phase,cpu: Game.cpu.getUsed() });
  }
  if (/:(denied|yield|deferred)$/.test(phase) && evidence.budget.length < 24) {
    evidence.budget.push({ phase,cpu: Game.cpu.getUsed() });
  }
};

export const observeRemoteActorSlice: NonNullable<NativeBotOptions['observeRemoteActorSlice']> = (start,deadline,home) => {
  const evidence = current();
  if (!evidence) return;
  const slices = evidence.slices ??= [];
  if (slices.length < 8) slices.push({ start,deadline,...(home ? { home } : {}) });
};

export function observeCourierTraffic(batch: Movement,submitted: SubmittedLookup): void {
  const evidence = current();
  if (!evidence) return;
  evidence.traffic = batch;
  const conflicts = batch.resolution.denied.filter(entry => entry.reason === 'destination-conflict');
  if (conflicts.length) evidence.deniedUnits = conflicts.flatMap(({ unit }) => {
    const creep = Game.getObjectById(unit as Id<Creep>);
    return creep ? [{ unit,name: creep.name,room: creep.pos.roomName,x: creep.pos.x,y: creep.pos.y,request: submitted(unit) }] : [];
  });
}

export const observeCourierPath: NonNullable<NativeBotOptions['observeMovementPath']> = sample => {
  const evidence = current();
  if (!evidence) return;
  const paths = evidence.paths ??= [];
  if (paths.length < 24) paths.push(sample);
};

export function courierTimingFrame(): TimingFrame | undefined { return current(); }
