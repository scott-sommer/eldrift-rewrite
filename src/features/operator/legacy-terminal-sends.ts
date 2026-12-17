import { framedIdentity } from '../../core/framed-identity';
import { stateKey } from '../../persistence/state-key';
import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import { createTerminalSendStore,minimumTerminalBatch } from '../trade/terminal-orders';
import type { TerminalRecipient,TerminalSendRequest } from '../trade/terminal-orders';

const lifetime = 1500;
interface Ports {
  tick(): number;
  entry(source: string): unknown;
  validates(resource: string): boolean;
  owns(room: string): boolean;
  recipient(room: string): TerminalRecipient | undefined;
}
interface LegacySend { resourceType: string; amount: number; destination: string; message?: string }
const markerSchema: StateSchema<{ intent: string }> = {
  owner: 'operator',version: 1,initial: () => ({ intent: '' }),migrations: {},
  valid: (value): value is { intent: string } => !!value && typeof (value as { intent?: unknown }).intent === 'string',
};
export function legacySendId(id: string) { return id.startsWith('legacy-send-') || id.startsWith('legacy-import-'); }

export function createLegacyTerminalOperator(state: StatePort,ports: Ports) {
  const store = createTerminalSendStore(state);
  function sendResources(from: string,resource: string,quantity: number,to: string,message = '') {
    const request = makeRequest(ports,from,{ resourceType: resource,amount: quantity,destination: to,message },
      'legacy-send-'+from+'-'+ports.tick());
    if (!request) return { status: 'refused' as const };
    const current = store.read().find(order => legacySendId(order.id) && order.from === from
      && (order.attempt || order.id === request.id || order.expiresAt > ports.tick() && order.sent < order.quantity));
    if (current) return { status: sameTransfer(request,current) ? 'existing' as const : 'busy' as const,id: current.id };
    return store.submit(request) ? { status: 'queued' as const,id: request.id } : { status: 'refused' as const };
  }
  function previewLegacySend(from: string) {
    const raw = ports.entry(from);
    if (raw === undefined || raw === null) return { status: 'empty' as const };
    const request = makeRequest(ports,from,raw,'legacy-import-'+from);
    if (!request) return { status: 'refused' as const };
    const intent = transferIdentity(request);
    const marker = peekState(state,stateKey('legacy-terminal-import',from),markerSchema);
    if (marker?.intent) return { status: marker.intent === intent ? 'imported' as const : 'conflict' as const,id: request.id };
    return { status: 'ready' as const,intent,request };
  }
  function importLegacySend(from: string,intent: string) {
    const preview = previewLegacySend(from);
    if (preview.status !== 'ready') return preview;
    if (preview.intent !== intent) return { status: 'changed' as const };
    const { request } = preview;
    const current = store.read().find(order => order.id === request.id);
    if (current ? !sameTransfer(request,current) : !store.submit(request)) return { status: 'conflict' as const };
    updateState(state,stateKey('legacy-terminal-import',from),markerSchema,() => ({ data: { intent },result: undefined }));
    return { status: 'imported' as const,id: request.id };
  }
  return { sendResources,previewLegacySend,importLegacySend };
}
function makeRequest(ports: Ports,from: string,raw: unknown,id: string): TerminalSendRequest | undefined {
  if (!validEntry(raw) || !ports.validates(raw.resourceType) || from === raw.destination) return;
  if (!ports.owns(from)) return;
  const recipient = ports.recipient(raw.destination);
  if (!ports.owns(raw.destination) && !recipient) return;
  return { id,from,to: raw.destination,resource: raw.resourceType,quantity: raw.amount,
    message: raw.message ?? '',reserveEnergy: 0,expiresAt: ports.tick()+lifetime,...(recipient ? { recipient } : {}) };
}
function validEntry(value: unknown): value is LegacySend {
  if (!value || typeof value !== 'object') return false;
  const item = value as LegacySend;
  return typeof item.resourceType === 'string' && typeof item.destination === 'string'
    && Number.isSafeInteger(item.amount) && item.amount >= minimumTerminalBatch && validMessage(item.message);
}
function validMessage(message: unknown) {
  return message === undefined || typeof message === 'string' && message.length <= 100;
}
function sameTransfer(left: TerminalSendRequest,right: TerminalSendRequest) {
  return transferIdentity(left) === transferIdentity(right);
}
function transferIdentity(request: TerminalSendRequest) {
  const { from,to,resource,quantity,message,recipient } = request;
  return framedIdentity([from,to,resource,String(quantity),message ?? '',...(recipient ? [recipient.username,recipient.terminal] : [])]);
}
