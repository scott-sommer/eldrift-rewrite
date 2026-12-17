import { createMemoryPort } from '../adapters/screeps/memory';
import { createTerminalSendStore } from '../features/trade/terminal-orders';
import type { TerminalSendRequest } from '../features/trade/terminal-orders';

export function createNativeTerminalOperator() {
  const store = createTerminalSendStore(createMemoryPort(() => Memory));
  return {
    queue(request: TerminalSendRequest) {
      if (request.policy !== undefined) return false;
      if (!RESOURCES_ALL.includes(request.resource as ResourceConstant) || request.expiresAt <= Game.time) return false;
      if (!Game.rooms[request.from]?.controller?.my || !Game.rooms[request.to]?.controller?.my) return false;
      return store.submit(request);
    },
    inspect(id: string) { return store.read().find(order => order.id === id); },
    remove(id: string) { return store.remove(id); },
  };
}
