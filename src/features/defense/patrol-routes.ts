import { room } from '../remotes/assignment-validation';
import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';

export interface PatrolWaypoint { room: string; x: number; y: number }
export interface PatrolRoute { name: string; home: string; waypoints: PatrolWaypoint[] }
export const patrolName = /^Patrol[A-Za-z0-9_-]{0,40}$/;
export const patrolOwner = (home: string,name: string) => 'patrol:' + home + ':' + name;
const key = 'defense/patrol-routes';

function coordinate(value: number) { return Number.isSafeInteger(value) && value >= 0 && value < 50; }
function validWaypoint(point: PatrolWaypoint) {
  return !!point && room(point.room) && coordinate(point.x) && coordinate(point.y);
}
function validRoute(route: PatrolRoute) {
  return !!route && typeof route.name === 'string' && patrolName.test(route.name) && room(route.home)
    && Array.isArray(route.waypoints) && route.waypoints.length > 0 && route.waypoints.length <= 32
    && route.waypoints.every(validWaypoint);
}

const schema: StateSchema<PatrolRoute[]> = {
  owner: 'defense',version: 1,migrations: {},initial: () => [],
  valid: (value): value is PatrolRoute[] => Array.isArray(value) && value.length <= 64 && value.every(validRoute)
    && new Set(value.map(route => patrolOwner(route.home,route.name))).size === value.length,
};

export function createPatrolRoutes(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    save(route: PatrolRoute) {
      return updateState(state,key,schema,current => {
        const data = [...current.filter(item => item.home !== route.home || item.name !== route.name),route];
        if (!schema.valid(data)) return { result: 'refused' as const };
        return { data,result: 'saved' as const };
      });
    },
    remove(home: string,name: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(item => item.home !== home || item.name !== name);
        return data.length === current.length ? { result: false } : { data,result: true };
      });
    },
  };
}
