import type { IntelRecord, IntelRoomStatus } from './model';
export interface IntelTraversalPolicy {
  mode: 'exploration' | 'known-safe';
  username: string;
  allies: readonly string[];
  blockedRooms: readonly string[];
  avoidUntil: Readonly<Record<string, number>>;
  allowKeeper: boolean;
  maximumAge: number;
  maximumRooms: number;
  unknownCost: number;
  staleCost: number;
  keeperCost: number;
}
export interface IntelTraversalPorts {
  /** Declared only when intel() returns fresh plain-data-validated snapshots with no shared mutable references. */
  readonly detachedReads?: true;
  /** The intel store already validated the complete record against the requested room schema. */
  readonly schemaValidated?: true;
  intel(room: string): IntelRecord;
  /** Current map status, independently of old observed room details. */
  status(room: string): IntelRoomStatus;
}
export type TraversalBlock = 'excluded' | 'temporary' | 'status' | 'hostile' | 'unclassified-threat'
  | 'keeper' | 'unknown' | 'stale' | 'room-budget' | 'admission';
export type IntelTraversalDecision =
  | { status: 'allowed'; confidence: 'known' | 'uncertain'; cost: number; refresh: boolean }
  | { status: 'blocked'; reason: TraversalBlock; refresh: boolean };
