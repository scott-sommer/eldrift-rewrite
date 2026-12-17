import { roomCoordinates } from '../../core/geometry/room-grid';
export function legacyFlagHome(kind: 'Scout' | 'Mine' | 'Reserve',name: string): string | undefined {
  const [head,home,...labels] = name.split(':');
  if (!head || !home || !head.startsWith(kind) || !/^[0-9]*$/.test(head.slice(kind.length)) || labels.some(label => !label)) return;
  try { roomCoordinates(home); return home; } catch { return; }
}
