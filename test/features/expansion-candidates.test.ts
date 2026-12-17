import { describe,expect,it } from 'vitest';
import { compareExpansionCandidates,scoreExpansionCandidate } from '../../src/features/expansion/candidates';
import type { RoomSummary } from '../../src/features/intel/model';

function candidate(summary: Partial<RoomSummary> = {},ownedGap = 3) {
  return scoreExpansionCandidate({ home: 'W0N1',username: 'us',distance: 2,ownedGap,nearbySources: 2,keeperNeighbors: 0,keeperSources: 0,
    summary: { room: 'W1N1',observedAt: 19,status: 'normal',statusTimestamp: null,highway: false,keeper: false,center: false,
      controller: { id: 'c',x: 24,y: 25,level: 0,owned: false,owner: null,reservation: null },
      sources: [{ id: 's',x: 12,y: 12,capacity: 1500 }],mineral: null,structures: [],units: [],exits: [],...summary } });
}

describe('automatic expansion ranking',() => {
  it('refuses unusable rooms and foreign reservations',() => {
    expect(candidate({ sources: [] })).toBeUndefined();
    expect(candidate({ keeper: true })).toBeUndefined();
    expect(candidate({ status: 'respawn' })).toBeUndefined();
    expect(candidate({ controller: { id: 'c',x: 24,y: 25,level: 0,owned: false,owner: null,
      reservation: { username: 'them',ticksToEnd: 200 } } })).toBeUndefined();
  });

  it('prefers separated colonies, then breaks ties deterministically',() => {
    const close = candidate({ room: 'W2N1' },1)!;
    const preferred = candidate({ room: 'W3N1' })!;
    const equal = candidate({ room: 'W4N1' })!;
    expect([equal,close,preferred].sort(compareExpansionCandidates)).toEqual([preferred,equal,close]);
    expect(preferred.controller).toEqual({ x: 24,y: 25 });
  });
});
