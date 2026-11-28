import type { Outcome } from '../../../../../core/execution/model';
import type { HomeWorldEnvironment,HomeWorldShared } from './model';
import type { createPaidHaulingMovement } from '../movement/frame';
import type { PaidHaulingForecastSeed } from '../service';

export function recoveryPathPort(seed: PaidHaulingForecastSeed,shared: HomeWorldShared,environment: HomeWorldEnvironment,
  movement: ReturnType<typeof createPaidHaulingMovement>): HomeWorldShared['recoverCourier'] {
  const workers = new Map(seed.workers.map(worker => [worker.name,worker]));
  const search = environment.courierBanking?.path;
  return (name,command,explicit): Outcome => {
    if (explicit || !search) return movement.recover(name,command,explicit);
    const worker = workers.get(name);
    if (!worker) throw new Error('Unknown recovery path worker');
    const tick = shared.inventory.tick();
    const result = search(worker,shared.body(worker.unit).position,command,tick);
    if (result.status !== 'complete') return { status: 'blocked',reason: 'recovery-path-'+result.status,retryAt: tick+1 };
    return movement.recover(name,command,result.path);
  };
}
