import { peekState,updateState } from '../../../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../../../persistence/versioned-state';
import { stateKey } from '../../../../persistence/state-key';
import { createStartupApprovals } from '../../../../features/remotes/startup/approvals/catalog';
import { decodeHomeJobInput,encodeHomeJobInput } from '../../../../features/remotes/startup/planning/home-job-input';
import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';
import type { StartupPlanningContext,StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';
import type { StartupSharedCommitments } from '../../../../capabilities/economy/startup/shared-model';
import { validPlanningContext,planningContextKey } from '../../../../features/remotes/startup/planning/validation';

type Peer = Pick<StartupSharedCommitments['cohorts'][number],'source' | 'generation'>;
export interface JointRouteSnapshot { query: StartupPlanningContext; expiresAt: number; peers: Peer[] }
interface RecordData extends JointRouteSnapshot { input: string }
const maximumInput = 262144;

export function writeJointRouteSnapshot(state: StatePort,query: StartupPlanningQuery,input: StartupHomeProjectInput): JointRouteSnapshot {
  const { room,source,generation,binding,observedAt } = query;
  const expiresAt = observedAt+input.spawning.cash.horizon+1;
  const snapshot = { query: { room,source,generation,binding,observedAt,expiresAt: query.expiresAt },expiresAt,
    peers: query.input.shared?.cohorts.map(peer => ({ source: peer.source,generation: peer.generation })) ?? [] };
  if (expiresAt <= Game.time) return snapshot;
  const data = { ...snapshot,input: encodeHomeJobInput(input) };
  if (data.input.length <= maximumInput) {
    const home = input.spawning.room;
    try {
      updateState(state,stateKey('remoteStartupJointGuidance',home),schema(home),current =>
        current && current.query.observedAt >= observedAt ? { result: false } : { result: true,data });
    } catch { return snapshot; }
  }
  return snapshot;
}

export function readJointRouteSnapshot(state: StatePort,home: string,tick: number) {
  try {
    const record = peekState(state,stateKey('remoteStartupJointGuidance',home),schema(home));
    if (!record || tick >= record.expiresAt) return undefined;
    const key = planningContextKey(record.query);
    const approved = createStartupApprovals(state,home).read().approvals.some(approval =>
      approval.approvedAt <= tick && planningContextKey(approval.job) === key);
    if (!approved) return undefined;
    const input = decodeHomeJobInput(record.input);
    const through = record.query.observedAt+input.spawning.cash.horizon+1;
    return input.spawning.room === home && record.expiresAt <= through ? { snapshot: record,input } : undefined;
  } catch { return undefined; }
}

function schema(home: string): StateSchema<RecordData | null> {
  return { owner: 'remotes',version: 1,migrations: {},initial: () => null,valid(value): value is RecordData | null {
    if (value === null) return true;
    if (!value || typeof value !== 'object') return false;
    const record = value as Partial<RecordData>;
    return validWindow(record,home) && typeof record.input === 'string' && record.input.length <= maximumInput &&
      Array.isArray(record.peers) && record.peers.length <= 8 && record.peers.every(validPeer);
  } };
}

function validWindow(record: Partial<RecordData>,home: string): boolean {
  return validPlanningContext(record.query,home,Game.time) && Number.isSafeInteger(record.expiresAt) &&
    record.expiresAt! > record.query.observedAt && record.expiresAt!-record.query.observedAt <= 10001;
}

function validPeer(peer: unknown): peer is Peer {
  if (!peer || typeof peer !== 'object') return false;
  const value = peer as Partial<Peer>;
  return typeof value.source === 'string' && value.source.length > 0 && value.source.length <= 240 &&
    Number.isSafeInteger(value.generation) && value.generation! > 0;
}
