import { visibleForeignRecipient } from './native-terminal-endpoints';
import { createLegacyTerminalOperator,legacySendId } from '../features/operator/legacy-terminal-sends';
import { editOperatorRooms } from '../features/operator/room-transaction';
import { createMemoryPort } from '../adapters/screeps/memory';
import { createTerminalSendStore } from '../features/trade/terminal-orders';
import type { TerminalSendRequest } from '../features/trade/terminal-orders';

export function createNativeTerminalOperator() {
  const state = createMemoryPort(() => Memory);
  const store = createTerminalSendStore(state);
  const owns = (room: string) => Game.rooms[room]?.controller?.my === true;
  const legacy = createLegacyTerminalOperator(state,{
    owns,recipient: room => visibleForeignRecipient(room),tick: () => Game.time,
    entry: source => (Memory as Memory & { sendQueue?: Record<string,unknown> }).sendQueue?.[source],
    validates: resource => RESOURCES_ALL.includes(resource as ResourceConstant),
  });
  function validRequest(request: TerminalSendRequest) {
    return !!request && typeof request.id === 'string' && request.policy === undefined && !legacySendId(request.id)
      && RESOURCES_ALL.includes(request.resource as ResourceConstant) && request.expiresAt > Game.time && owns(request.from);
  }
  return {
    ...legacy,
    setDrain(room: string,enabled: boolean) {
      return editOperatorRooms(state,[{ home: room,apply: settings => ({ ...settings,
        override: { ...settings.override as object,terminalDrainEnabled: enabled },
      }) }],owns);
    },
    queue(request: TerminalSendRequest) {
      if (!validRequest(request) || request.recipient || !owns(request.to)) return false;
      return store.submit(request);
    },
    queueExternal(request: Omit<TerminalSendRequest,'recipient'>,username: string) {
      if (!validRequest(request) || typeof username !== 'string' || !username) return false;
      const recipient = visibleForeignRecipient(request.to,username);
      return !!recipient && store.submit({ ...request,recipient });
    },
    inspect(id: string) { return store.read().find(order => order.id === id); },
    remove(id: string) { return store.remove(id); },
  };
}
