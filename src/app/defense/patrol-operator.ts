import { createPatrolRoutes,patrolName,patrolOwner } from '../../features/defense/patrol-routes';
import type { PatrolRoute } from '../../features/defense/patrol-routes';
import type { StatePort } from '../../persistence/versioned-state';

interface PatrolMarker { flag: Flag; home: string; name: string; index: number }
type Selection = { route: PatrolRoute; flags: Flag[] };

const owns = (home: string) => Game.rooms[home]?.controller?.my === true;

export function createPatrolOperator(state: StatePort) {
  const saved = createPatrolRoutes(state);
  return {
    inspectPatrols: saved.read,
    cancelPatrol(home: string,name: string) { return owns(home) && saved.remove(home,name); },
    processPatrol(name: string,home?: string) {
      const selections = readPatrolMarkers().filter(item => item.route.name === name && (home === undefined || item.route.home === home));
      if (selections.length !== 1) return { status: selections.length ? 'ambiguous' : 'invalid-route' };
      const { route,flags } = selections[0]!;
      const status = saved.save(route);
      if (status === 'saved') for (const flag of flags) flag.remove();
      return { status,home: route.home,waypoints: route.waypoints.length };
    },
  };
}

export function readPatrolMarkers(): Selection[] {
  const groups = new Map<string,PatrolMarker[]>();
  for (const flag of Object.values(Game.flags)) {
    const marker = readMarker(flag);
    if (!marker) continue;
    const key = patrolOwner(marker.home,marker.name);
    const group = groups.get(key) ?? [];
    group.push(marker);
    groups.set(key,group);
  }
  return [...groups.values()].flatMap(group => {
    const selection = orderedRoute(group);
    return selection ? [selection] : [];
  });
}

function readMarker(flag: Flag): PatrolMarker | undefined {
  const [name,indexText,home,...extra] = flag.name.split(':');
  if (!name || !patrolName.test(name) || !home || !owns(home)) return;
  const index = indexText && /^[1-9][0-9]?$/.test(indexText) && !extra.length ? Number(indexText) : 0;
  return { name,home,index,flag };
}

function orderedRoute(group: PatrolMarker[]): Selection | undefined {
  if (group.length > 32) return;
  const ordered = group.sort((a,b) => a.index-b.index), first = ordered[0]!;
  if (!ordered.every((item,index) => item.index === index+1)) return;
  return { route: { name: first.name,home: first.home,waypoints: ordered.map(({ flag }) => ({
    room: flag.pos.roomName,x: flag.pos.x,y: flag.pos.y,
  })) },flags: ordered.map(item => item.flag) };
}
