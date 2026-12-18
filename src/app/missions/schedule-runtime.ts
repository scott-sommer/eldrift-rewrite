import { validMissionId } from '../../features/missions/plan';
import type { MissionSchedule,ScheduleOrigin } from '../../features/missions/schedule-model';
import { createMissionScheduleStore } from '../../features/missions/schedule-store';
import { createMissionRunStore } from '../../features/missions/run-store';
import type { StatePort } from '../../persistence/versioned-state';
import { missionReleased } from './release';
import { missionBody } from './recruitment';

export function createMissionScheduler(state: StatePort) {
  const schedules = createMissionScheduleStore(state), runs = createMissionRunStore(state);
  return () => {
    const tick = Game.time;
    const due = schedules.read().filter(item => item.status === 'waiting' && item.nextAt <= tick && item.retryAt <= tick)
      .sort((a,b) => a.nextAt-b.nextAt || a.id.localeCompare(b.id)).slice(0,4);
    for (const schedule of due) launch(schedule,tick);
  };
  function launch(schedule: MissionSchedule,tick: number) {
    const id = schedule.interval ? schedule.id + '_' + schedule.wave : schedule.id;
    if (!validMissionId(id)) return schedules.settle(schedule,tick,{ status: 'failed',error: 'invalid-wave-id' });
    const origin = { schedule: schedule.id,generation: schedule.generation,wave: schedule.wave };
    const existing = runs.read().find(run => run.id === id);
    if (existing) return schedules.settle(schedule,tick,sameOrigin(existing.origin,origin)
      ? { status: 'launched',id } : { status: 'failed',error: 'run-id-conflict' });
    if (!availableRoster(schedule)) return schedules.settle(schedule,tick,{ status: 'failed',error: 'unavailable-roster' });
    const template = schedule.template;
    const duration = template.progress.expiresAt-template.progress.wakeAt;
    const run = { ...template,id,origin,progress: { ...template.progress,wakeAt: tick,expiresAt: tick+duration } };
    const attempted = runs.start(run);
    const outcome = attempted === 'capacity' && reclaimWave() ? runs.start(run) : attempted;
    return schedules.settle(schedule,tick,outcome === 'started' ? { status: 'launched',id }
      : outcome === 'capacity' ? { status: 'retry' } : { status: 'failed',error: outcome });
  }
  function reclaimWave(): boolean {
    const schedulesById = new Map(schedules.read().map(item => [item.id,item]));
    const retired = runs.read().find(run => {
      if (run.status === 'active' || !run.origin) return false;
      const schedule = schedulesById.get(run.origin.schedule);
      return !!schedule?.interval && schedule.generation === run.origin.generation
        && run.origin.wave+1 < schedule.wave && missionReleased(state,run);
    });
    return !!retired && runs.forget(retired.id);
  }
}

function sameOrigin(saved: ScheduleOrigin | undefined,expected: ScheduleOrigin): boolean {
  return saved?.schedule === expected.schedule && saved.generation === expected.generation && saved.wave === expected.wave;
}

function availableRoster(schedule: MissionSchedule): boolean {
  return schedule.template.roster.every(member => {
    const room = Game.rooms[member.home];
    return !!room?.controller?.my && missionBody(room,member.role).length > 0;
  });
}
