/** Rotate a detached roster after the last completed visitor, including a vanished cursor actor. */
export function actorsAfter<T extends { name: string }>(input: readonly T[],after: string | null): T[] {
  const sorted = [...input].sort((a,b) => a.name.localeCompare(b.name));
  const start = after === null ? 0 : Math.max(0,sorted.findIndex(item => item.name.localeCompare(after) > 0));
  return [...sorted.slice(start),...sorted.slice(0,start)];
}
