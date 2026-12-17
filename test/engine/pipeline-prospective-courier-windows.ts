import type { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';

type Project = ReturnType<typeof createStartupHomeProject>;
const windows = [{ first: 200,last: 237 },{ first: 305,last: 340 }];

export function projectCourierWindows(project: Project,epoch: number,through: number,end: number) {
  const frames = [];
  for (const window of windows) {
    const start = Math.max(through,window.first-epoch),stop = Math.min(end,window.last+1-epoch);
    if (start >= stop) continue;
    project.advance(start-through);
    for (let tick=start;tick<stop;tick++) {
      frames.push(snapshot(project,epoch+tick));
      project.advance(1);
    }
    through = stop;
  }
  project.advance(end-through);
  return frames;
}

function snapshot(project: Project,tick: number) {
  const frame = project.checkpoint();
  return { tick,outside: frame.outside,sources: frame.sources.map(source => ({
    source: source.id,stock: source.delivery.containerEnergy,
    workers: source.couriers.map(worker => ({ request: worker.request,cargo: worker.cargo,phase: worker.phase,nextAt: worker.nextAt })),
    trips: source.trips,
  })) };
}
