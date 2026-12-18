import { afterEach,expect,test,vi } from 'vitest';
import { observeMarkedTargets } from '../../src/app/missions/siege-stage';

afterEach(() => vi.unstubAllGlobals());

function fixture(structures: readonly object[],my = false) {
  for (const [key,value] of Object.entries({ LOOK_STRUCTURES: 'structure',STRUCTURE_RAMPART: 'rampart',STRUCTURE_CONTROLLER: 'controller' })) {
    vi.stubGlobal(key,value);
  }
  const mark = { room: 'E0N1',x: 20,y: 20 };
  const room = { controller: { my },lookForAt: vi.fn((_kind,x,y) => x === mark.x && y === mark.y ? structures : []) } as unknown as Room;
  return { room,mark };
}

test('siege targets stay on marked tiles and prioritize an occupying rampart', () => {
  const rampart = { structureType: 'rampart',hits: 900,owner: { username: 'rival' } };
  const store = { structureType: 'storage',hits: 1000,owner: { username: 'rival' } };
  const { mark,room } = fixture([store,rampart,{ structureType: 'controller',hits: 100 }]);
  expect(observeMarkedTargets(room,[mark],[])).toEqual({ protected: false,targets: [rampart] });
  expect(observeMarkedTargets(room,[{ ...mark,x: 21 }],[])).toEqual({ protected: false,targets: [] });
});

test('owned and allied marked structures are protected even when another target is available', () => {
  const wall = { structureType: 'constructedWall',hits: 900 };
  const ally = { structureType: 'rampart',hits: 1000,owner: { username: 'friendly' } };
  const allied = fixture([wall,ally]);
  expect(observeMarkedTargets(allied.room,[allied.mark],['friendly'])).toEqual({ protected: true,targets: [] });
  const home = fixture([wall],true);
  expect(observeMarkedTargets(home.room,[home.mark],[])).toEqual({ protected: true,targets: [] });
});
