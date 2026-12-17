import type { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';

export function projectFrames(home: ReturnType<typeof createStartupHomeProject>,count: number) {
  return Array.from({ length: count },() => {
    const frame = home.checkpoint();
    home.advance(1);
    return { tick: frame.tick,sources: frame.sources.map(source => ({
      id: source.id,stock: source.delivery.containerEnergy,
      workers: source.couriers.map(worker => ({ request: worker.request,cargo: worker.cargo,phase: worker.phase,nextAt: worker.nextAt })),
      trips: source.trips,
    })) };
  });
}

