import { expect, test } from 'vitest';
import { decideKeeperPatrol, keeperHarvestUntil, observeKeeperFacts } from '../../src/features/expeditions/keeper-patrol';
import type { KeeperPatrolFacts } from '../../src/features/expeditions/keeper-patrol';
import type { RoomSummary } from '../../src/features/intel/model';

const facts: KeeperPatrolFacts = { tick: 100,visible: true,foreignThreat: false,keepers: [],
  lairs: [{ id: 'lair',x: 10,y: 10,respawnsAt: 125 }] };
const view = { position: { x: 10,y: 11 },present: true,paired: true,combatReady: true,expiresAt: 200,respawnMargin: 30 };

test('uses the earliest live deadline and closes the harvesting window before respawn', () => {
  expect(keeperHarvestUntil(facts,5)).toBe(120);
  expect(keeperHarvestUntil({ ...facts,tick: 120 },5)).toBeUndefined();
  expect(keeperHarvestUntil({ ...facts,lairs: [...facts.lairs,{ id: 'unknown',x: 12,y: 12 }] },5)).toBeUndefined();
  expect(keeperHarvestUntil({ ...facts,visible: false },5)).toBeUndefined();
  expect(decideKeeperPatrol(facts,view)).toMatchObject({ phase: 'patrol',target: { id: 'lair' } });
});

test('tracks active Keepers independently of configured allies and recalls on other threats', () => {
  const summary: RoomSummary = { room: 'W4N4',observedAt: 100,status: 'normal',statusTimestamp: null,controller: null,
    sources: [],mineral: null,structures: [],units: [{ id: 'keeper',x: 10,y: 10,owner: 'Source Keeper',owned: false,power: false }],
    exits: [],highway: false,keeper: true,center: false };
  const allied = new Set(['Source Keeper']);
  const live = observeKeeperFacts(summary,100,allied);
  expect(decideKeeperPatrol(live,view)).toMatchObject({ phase: 'engage',target: { id: 'keeper' } });
  expect(keeperHarvestUntil({ ...live,lairs: facts.lairs },5)).toBeUndefined();
  expect(observeKeeperFacts(summary,101,allied).visible).toBe(false);
  expect(decideKeeperPatrol({ ...live,foreignThreat: true },view).phase).toBe('recall');
  expect(decideKeeperPatrol(live,{ ...view,combatReady: false }).phase).toBe('recall');
});
