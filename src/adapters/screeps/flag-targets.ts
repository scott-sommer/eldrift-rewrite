import type { Position } from '../../capabilities/movement/step';
import { validateAvoidancePosition } from '../../capabilities/movement/avoidance';
import { roomCoordinates } from '../../core/geometry/room-grid';
/** Tick-local plain goals; no feature, pathfinder or persistent mission ownership. */
export function createNativeFlagTargets() {
  let tick = -1, names: string[] = [];
  const goals = new Map<string, Position | undefined>();
  function resolve(key: string,matching: (name: string) => boolean): Position | undefined {
    if (tick !== Game.time) { tick = Game.time; names = Object.keys(Game.flags ?? {}).sort(); goals.clear(); }
    if (!goals.has(key)) {
      const name = names.find(matching), flag = name === undefined ? undefined : Game.flags[name];
      goals.set(key, flag ? position(flag.pos) : undefined);
    }
    const goal = goals.get(key);
    return goal ? { ...goal } : undefined;
  }
  return {
    resolve(selector: string): Position | undefined {
      return selector ? resolve('selector:'+selector,name => name.includes(selector)) : undefined;
    },
    scout(home: string): Position | undefined {
      return resolve('legacy-scout:'+home,name => legacyScoutHome(name) === home);
    },
  };
}
function legacyScoutHome(name: string): string | undefined {
  const [,home] = /^Scout[0-9]*:([WE](?:0|[1-9][0-9]*)[NS](?:0|[1-9][0-9]*))(?::[^:]+)*$/.exec(name) ?? [];
  return home;
}
function position(value: RoomPosition): Position {
  const result = { room: value.roomName, x: value.x, y: value.y };
  validateAvoidancePosition(result); roomCoordinates(result.room);
  return result;
}
