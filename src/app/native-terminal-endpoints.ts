import type { TerminalRecipient } from '../features/trade/terminal-orders';

export function ownedTerminal(room: string) {
  const view = Game.rooms[room], terminal = view?.terminal;
  return view?.controller?.my && terminal?.my && terminal.isActive() ? terminal : undefined;
}

export function visibleForeignRecipient(room: string,username?: string): TerminalRecipient | undefined {
  const view = Game.rooms[room], terminal = view?.terminal;
  if (!terminal || terminal.my || !terminal.isActive()) return;
  const owner = terminal.owner?.username;
  if (!owner || view.controller?.owner?.username !== owner || (username !== undefined && username !== owner)) return;
  return { username: owner,terminal: terminal.id };
}

export function terminalRecipientMatches(room: string,recipient: TerminalRecipient | undefined) {
  if (!recipient) return ownedTerminal(room);
  const actual = visibleForeignRecipient(room,recipient.username);
  if (actual?.terminal === recipient.terminal) return Game.rooms[room]?.terminal;
}
