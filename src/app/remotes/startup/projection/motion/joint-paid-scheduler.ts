import type { BeginPaidExit,JointCapture } from './joint-proposal';
import type { PaidCourierContinuation } from './continuation-model';

type Courier = JointCapture['couriers'][number];
interface PendingCourier {
  courier: Courier;
  guard: () => boolean;
  exit?: ReturnType<BeginPaidExit>;
  result?: PaidCourierContinuation;
}

export function createJointPaidScheduler(couriers: readonly Courier[]) {
  const pending: PendingCourier[] = couriers.map(courier => ({ courier,guard: () => false }));
  return (guard: () => boolean) => {
    for (const worker of pending) {
      if (!guard()) break;
      const reason = advanceCourier(worker,guard);
      if (reason) return { status: 'deferred' as const,reason: worker.courier.name+':'+reason };
    }
    const routes = new Map<string,PaidCourierContinuation[]>();
    for (const { result } of pending) {
      if (!result) return { status: 'pending' as const };
      const source = routes.get(result.source) ?? [];
      source.push(result);
      routes.set(result.source,source);
    }
    return { status: 'ready' as const,routes };
  };
}

function advanceCourier(worker: PendingCourier,guard: () => boolean): string | undefined {
  if (worker.result) return undefined;
  worker.guard = guard;
  if (worker.exit) return advanceExit(worker,worker.exit);
  const primary = worker.courier.primary.advance(guard,1);
  if (primary.status === 'pending') return undefined;
  if (primary.status === 'deferred') return primary.reason;
  if (!worker.courier.beginExit) { worker.result = primary.compilation; return undefined; }
  worker.exit = worker.courier.beginExit(primary.compilation,() => worker.guard());
  return guard() ? advanceExit(worker,worker.exit) : undefined;
}

function advanceExit(worker: PendingCourier,exit: ReturnType<BeginPaidExit>): undefined {
  const stage = exit.next();
  if (stage.done) worker.result = stage.value;
  return undefined;
}
