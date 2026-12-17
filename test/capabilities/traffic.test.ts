import { expect, test } from 'vitest';
import { resolveTraffic } from '../../src/capabilities/movement/traffic/resolve';
import type { TrafficRequest, Occupant } from '../../src/capabilities/movement/traffic/model';
const pos = (x: number, room = 'W0N0') => ({ room, x, y: 20 });
const move = (unit: string, from: number, to: number, priority = 0): TrafficRequest => ({ unit, owner: 'work', from: pos(from), to: pos(to), priority, mobile: true });
const occupancy = (requests: TrafficRequest[]): Occupant[] => requests.map(request => ({ unit: request.unit, position: request.from }));
const accepted = (requests: TrafficRequest[], extra: Occupant[] = []) => resolveTraffic(requests, [...occupancy(requests), ...extra], () => true).accepted.map(request => request.unit);
test('destination contention is deterministic by priority then unit ID', () => {
  const requests = [move('b', 21, 20), move('a', 19, 20)];
  expect(accepted(requests)).toEqual(['a']);
  expect(accepted([...requests].reverse())).toEqual(['a']);
  expect(accepted([{ ...requests[0]!, priority: 2 }, requests[1]!])).toEqual(['b']);
});
test('movement chains and swaps succeed only when all occupants can leave', () => {
  expect(accepted([move('a', 20, 21), move('b', 21, 22)])).toEqual(['a', 'b']);
  expect(accepted([move('a', 20, 21), move('b', 21, 20)])).toEqual(['a', 'b']);
  expect(accepted([move('a', 20, 21), move('b', 21, 22)], [{ unit: 'stationary', position: pos(22) }])).toEqual([]);
  expect(accepted([move('a', 20, 21), { ...move('b', 21, 22), mobile: false }])).toEqual([]);
});
test('formation group rejection propagates to dependent outsiders', () => {
  const requests = [{ ...move('a', 20, 21), group: 'formation' }, { ...move('b', 23, 24), group: 'formation' }, move('c', 19, 20)];
  expect(accepted(requests, [{ unit: 'stationary', position: pos(24) }])).toEqual([]);
});
test('room identity separates destination tiles and invalid origins/duplicates fail', () => {
  const requests = [move('a', 19, 20), { ...move('b', 21, 20), to: pos(20, 'E0N0') }];
  expect(accepted(requests)).toEqual(['a', 'b']);
  expect(() => resolveTraffic(requests, [], () => true)).toThrow('origin');
  expect(() => resolveTraffic([requests[0]!, requests[0]!], occupancy([requests[0]!]), () => true)).toThrow('duplicate');
  expect(resolveTraffic([requests[0]!], occupancy([requests[0]!]), () => false).denied).toEqual([{ unit: 'a', reason: 'invalid-step' }]);
});

test('exit transit and landing both contend with other destinations', () => {
  const exit = { ...move('a', 48, 0), to: pos(0, 'E0N0'), via: pos(49) };
  const local = move('b', 47, 49);
  const remote = { ...move('c', 1, 0), from: pos(1, 'E0N0'), to: pos(0, 'E0N0') };
  expect(accepted([exit, local, remote])).toEqual(['a']);
  expect(accepted([exit], [{ unit: 'block', position: pos(49) }])).toEqual([]);
  expect(accepted([exit], [{ unit: 'block', position: pos(0, 'E0N0') }])).toEqual([]);
});

test('exit dependencies allow a landing occupant to leave and propagate its blockage', () => {
  const exit = { ...move('a', 48, 0), to: pos(0, 'E0N0'), via: pos(49) };
  const inward = { ...move('b', 0, 1), from: pos(0, 'E0N0'), to: pos(1, 'E0N0') };
  expect(accepted([exit, inward])).toEqual(['b', 'a']);
  expect(accepted([exit, inward], [{ unit: 'block', position: pos(1, 'E0N0') }])).toEqual([]);
});

test('planned order keeps named winners stable when native IDs and submission order change',() => {
  for (const [first,second] of [['native-z','native-a'],['native-a','native-z']]) {
    const requests = [{ ...move(first!,19,20),order: 'ed-1' },{ ...move(second!,21,20),order: 'ed-2' }];
    expect(accepted(requests)).toEqual([first]);
    expect(accepted([...requests].reverse())).toEqual([first]);
    expect(accepted([{ ...requests[1]!,priority: 1 },requests[0]!])).toEqual([second]);
  }
});
test('duplicate ordering keys retain deterministic native fallback and malformed keys refuse',() => {
  const requests = [{ ...move('b',19,20),order: 'same' },{ ...move('a',21,20),order: 'same' }];
  expect(accepted(requests)).toEqual(['a']);
  expect(() => accepted([{ ...requests[0]!,order: '' }])).toThrow('order');
});

test('a failed priority winner yields its destination to a feasible swap',() => {
  const requests = [move('a',22,21),move('b',20,21),move('c',21,20)];
  expect(accepted(requests)).toEqual(['b','c']);
  expect(accepted([...requests].reverse())).toEqual(['b','c']);
  expect(accepted([requests[0]!,{ ...requests[1]!,group: 'swap' },requests[2]!,
    { ...move('d',24,25),group: 'swap' }],[{ unit: 'parked',position: pos(25) }])).toEqual([]);
});

test('clearing a landing beats equal-priority competition without overriding explicit priorities', () => {
  const arriving = move('z',0,1);
  const peer = move('a',2,1);
  const following = { ...move('next',48,0),from: pos(48,'W1N0'),via: pos(49,'W1N0') };
  expect(accepted([peer,arriving,following])).toEqual(['z','next']);
  expect(accepted([following,arriving,{ ...peer,priority: 1 }])).toEqual(['a']);
});

test('a dependency that clears a landing wins against an equal-priority interior approach', () => {
  const landing = move('landing',0,1);
  const leaving = move('z',1,2);
  const competing = move('a',3,2);
  expect(accepted([competing,leaving,landing])).toEqual(['landing','z']);
  expect(accepted([landing,leaving,{ ...competing,priority: 1 }])).toEqual(['a']);
  expect(accepted([landing,competing,{ ...leaving,mobile: false }])).toEqual(['a']);
});

test('a declared group missing a member cannot move or claim its destination', () => {
  const head = { ...move('head',20,21,10),group: 'train',groupSize: 2 };
  const follower = { ...move('tail',19,20,10),group: 'train',groupSize: 2 };
  const outsider = move('ordinary',22,21);
  const incomplete = resolveTraffic([head,outsider],occupancy([head,follower,outsider]),() => true);
  expect(incomplete.accepted.map(request => request.unit)).toEqual(['ordinary']);
  expect(incomplete.denied).toEqual([{ unit: 'head',reason: 'group-blocked' }]);
  expect(accepted([head,follower,outsider])).toEqual(['head','tail']);
});
