import type { TransitFramePorts } from '../../../movement/transit/frame';
import { copyPlain } from '../../../../core/plain-data';
import { validWorldPosition } from '../../../../core/geometry/world-position';
import { tileKey } from '../../../movement/traffic/model';
import type { Occupant,TrafficRequest } from '../../../movement/traffic/model';
import { trafficOccupancy,validateRequests } from '../../../movement/traffic/validation';
import { movementTransition,stepDirection } from '../../../movement/transition';
import type { StartupHomeTrafficFrame } from './model';

export function prepareOutsideTraffic(frames: readonly StartupHomeTrafficFrame[],horizon: number,courierIds: readonly string[]) {
  if (frames.length > Math.min(horizon+1,128)) throw new Error('Home outside traffic frame bound');
  const result = new Map<number,StartupHomeTrafficFrame>(),owned = new Set(courierIds);
  for (const raw of frames) {
    const frame = copyPlain(raw);
    if (!Number.isSafeInteger(frame.tick) || frame.tick < 0 || frame.tick > horizon || result.has(frame.tick)) throw new Error('Invalid home outside traffic clock');
    validateOutsideFrame(frame,owned);
    result.set(frame.tick,frame);
  }
  return result;
}

function validateOutsideFrame(frame: StartupHomeTrafficFrame,owned: ReadonlySet<string>): void {
  if (frame.occupants.length > 48 || frame.occupants.some(actor => owned.has(actor.unit) || !validWorldPosition(actor.position))) {
    throw new Error('Invalid home outside traffic actors');
  }
  validateRequests(frame.requests,trafficOccupancy(frame.occupants),48);
  if (!frame.requests.every(validTransition)) throw new Error('Invalid home outside traffic move');
}

function validTransition(request: TrafficRequest): boolean {
  const step = movementTransition(request.from,stepDirection(request.from,request.via ?? request.to));
  return !!step && tileKey(step.landing) === tileKey(request.to) && tileKey(step.local) === tileKey(request.via ?? request.to);
}

export function homeTrafficFrame<Ports extends TransitFramePorts>(occupants: readonly Occupant[],ports: Ports,outside?: StartupHomeTrafficFrame) {
  if (!outside) return { occupants,ports };
  const outsideRequests = new Set(outside.requests);
  const combined = { ...ports,outsideRequests: outside.requests,
    legal: (request: TrafficRequest) => outsideRequests.has(request) || ports.legal(request) };
  return { occupants: [...occupants,...outside.occupants],ports: combined };
}
