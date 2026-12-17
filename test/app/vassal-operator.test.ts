import { afterEach,expect,test,vi } from 'vitest';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createNativeRemoteFlags } from '../../src/app/native-remote-flags';
import { createVassalStore,sponsoredCandidateRooms } from '../../src/features/operator/vassals';

afterEach(() => vi.unstubAllGlobals());

test('Vassal markers durably register one sponsor and reject a room mismatch or conflicting sponsor', () => {
  const memory = {};
  const port = createMemoryPort(() => memory);
  const mark = (name: string,roomName: string) => ({ name,pos: { roomName },remove: vi.fn() });
  const valid = mark('Vassal:W0N1:E0N1','E0N1');
  const wrongPosition = mark('Vassal:W0N1:E0N2','E0N3');
  const rival = mark('Vassal:W0N2:E0N1','E0N1');
  vi.stubGlobal('Game',{ time: 10,rooms: { W0N1: { controller: { my: true } },W0N2: { controller: { my: true } } },
    flags: { valid,wrongPosition,rival } });
  const operator = createNativeRemoteFlags(port);
  expect(operator.processVassals().map(result => result.status)).toEqual(['registered','refused','conflict']);
  expect(valid.remove).not.toHaveBeenCalled();
  const reloaded = createNativeRemoteFlags(port);
  expect(reloaded.processVassals('W0N1').map(result => result.status)).toEqual(['existing','refused']);
  expect(reloaded.addReservation('E0N1','W0N2')).toBe('conflict');
  expect(reloaded.inspectVassals()).toEqual([{ home: 'W0N1',room: 'E0N1' }]);
  expect(reloaded.removeVassal('W0N2','E0N1')).toBe(false);
  expect(reloaded.removeVassal('W0N1','E0N1')).toBe(true);
  expect(reloaded.addReservation('E0N1','W0N2')).toBe('queued');
  expect(reloaded.processVassals('W0N1').map(result => result.status)).toEqual(['conflict','refused']);
});

test('remote candidates honor exclusive sponsorship and prioritize explicit requests', () => {
  const port = createMemoryPort(() => ({}));
  const entries = createVassalStore(port).read();
  expect(sponsoredCandidateRooms('W0N2',['E0N2'],['E0N1'],entries)).toEqual(['E0N2','E0N1']);
  const vassals = [{ home: 'W0N1',room: 'E0N1' }];
  expect(sponsoredCandidateRooms('W0N1',['E0N2'],['E0N3','E0N1'],vassals)).toEqual(['E0N2','E0N1','E0N3']);
  expect(sponsoredCandidateRooms('W0N2',['E0N1'],['E0N3'],vassals)).toEqual(['E0N3']);
});

test('a separate attack in the watch window occupies the room until a sponsor resets it', () => {
  const memory = {};
  const port = createMemoryPort(() => memory);
  const store = createVassalStore(port);
  const entry = { home: 'W0N1',room: 'E0N1' };
  expect(store.add(entry)).toBe('registered');
  const first = store.attack(entry,10);
  expect(first).toEqual({ ...entry,invadedUntil: 2010,watchUntil: 3010 });
  expect(store.attack(entry,2009)).toEqual(first);
  const reloaded = createVassalStore(port);
  expect(sponsoredCandidateRooms(entry.home,[entry.room],[],reloaded.read(),2009)).toEqual([]);
  expect(sponsoredCandidateRooms(entry.home,[entry.room],[],reloaded.read(),2010)).toEqual([entry.room]);
  expect(reloaded.attack(entry,2010)).toEqual({ ...first,occupied: true });
  expect(sponsoredCandidateRooms(entry.home,[],[],reloaded.read(),9000)).toEqual([]);
  expect(reloaded.reset('W0N2',entry.room)).toBe(false);
  expect(reloaded.reset(entry.home,entry.room)).toBe(true);
  expect(reloaded.read()).toEqual([entry]);
  reloaded.attack(entry,10);
  expect(reloaded.attack(entry,3010)).toEqual({ ...entry,invadedUntil: 5010,watchUntil: 6010 });
});
