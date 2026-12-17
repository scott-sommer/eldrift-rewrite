export interface HuntCursor { index: number; direction: 1 | -1 }

export function advanceHuntRoute(cursor: HuntCursor,length: number): HuntCursor | undefined {
  if (length <= 1) return undefined;
  const next = cursor.index+cursor.direction;
  if (next >= length) return { index: length-2,direction: -1 };
  if (next < 0) return { index: 1,direction: 1 };
  return { index: next,direction: cursor.direction };
}
