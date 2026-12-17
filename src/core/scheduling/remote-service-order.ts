export type RemoteServiceRole = 'miner' | 'courier';

/** Give each role the first visit on alternating frames when both have work. Other visits retain rotation order. */
export function prioritizeRemoteService<T extends { name: string }>(ordered: readonly T[],tick: number,role: (actor: T) => RemoteServiceRole | undefined): readonly T[] {
  const preferred = tick % 2 === 0 ? 'miner' : 'courier';
  const roster = ordered.map(actor => ({ actor,role: role(actor) }));
  if (!roster.some(actor => actor.role !== undefined && actor.role !== preferred)) return ordered;
  const eligible = roster.filter(actor => actor.role === preferred).map(({ actor }) => actor).sort((a,b) => a.name.localeCompare(b.name));
  if (!eligible.length) return ordered;
  const first = eligible[Math.floor(tick/2) % eligible.length]!;
  return [first,...ordered.filter(actor => actor !== first)];
}
