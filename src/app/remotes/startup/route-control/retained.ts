import { openState,peekState,saveState } from '../../../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../../../persistence/versioned-state';
import { stateKey } from '../../../../persistence/state-key';
import { validPaidCourierRouteRecord } from '../../../../features/remotes/startup/routes/validation';
import { paidRouteContextMatches } from './program';
import type { RetainedCourierLineage } from '../home-observation/model';

export function retainedCourierRoutes(state: StatePort,home: string) {
  const key = stateKey('remoteRecoveryLineage',home);
  const schema: StateSchema<RetainedCourierLineage[]> = {
    owner: 'remotes',version: 1,initial: () => [],migrations: {},
    valid: (value): value is RetainedCourierLineage[] => validArchive(value,home),
  };
  const read = () => peekState(state,key,schema) ?? [];
  return { read,retain(lineage: RetainedCourierLineage,tick: number): void {
    const unit = lineage.historical.program.unit;
    const current = read();
    const entries = current.filter(entry => entry.historical.program.expiresAt > tick && entry.historical.program.unit !== unit);
    openState(state,key,schema);
    saveState(state,key,schema,[...entries,lineage]);
  } };
}

function validArchive(value: unknown,home: string): boolean {
  if (!Array.isArray(value) || value.length > 64 || JSON.stringify(value).length > 1048576) return false;
  try {
    return value.every(entry => validEntry(entry,home)) && new Set(value.map(entry => entry.historical.program.unit)).size === value.length;
  } catch { return false; }
}

function validEntry(entry: RetainedCourierLineage,home: string): boolean {
  const route = entry.historical;
  return validPaidCourierRouteRecord({ home,revision: 0,clock: route.observedAt,routes: [route] },home)
    && paidRouteContextMatches(route.program,entry.context)
    && entry.context.plan.home === home;
}
