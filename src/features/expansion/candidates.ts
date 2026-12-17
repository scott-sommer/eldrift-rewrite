import type { RoomSummary } from '../intel/model';

interface CandidateInput {
  home: string;
  username: string;
  summary: RoomSummary;
  distance: number;
  ownedGap: number | undefined;
  nearbySources: number;
  keeperNeighbors: number;
  keeperSources: number;
}

export interface ExpansionCandidate {
  home: string;
  room: string;
  controller: { x: number; y: number };
  score: number;
  distance: number;
  ownedGap: number | undefined;
}

export function claimableIntel(summary: RoomSummary,username: string) {
  const controller = summary.controller;
  return !!controller && !controller.owner && !controller.owned && summary.status === 'normal'
    && !summary.keeper && !summary.center && !summary.highway && summary.sources.length > 0
    && (!controller.reservation || controller.reservation.username === username);
}

export function scoreExpansionCandidate(input: CandidateInput): ExpansionCandidate | undefined {
  const { summary,username,home,distance,ownedGap,nearbySources,keeperNeighbors,keeperSources } = input;
  if (summary.room === home || !claimableIntel(summary,username)) return;
  const { x,y } = summary.controller!;
  const assets = summary.sources.length*110 + nearbySources*95 + keeperSources*140 + keeperNeighbors*180;
  const danger = (summary.units.some(unit => !unit.owned) ? 25 : 0)
    + (summary.structures.some(structure => structure.hostile) ? 80 : 0);
  const score = assets - distance*24 - danger + spacingScore(ownedGap) + exitScore(summary.exits.length);
  return { home,room: summary.room,controller: { x,y },score,distance,ownedGap };
}

function exitScore(count: number) { return count <= 2 ? 18 : count === 3 ? 8 : 0; }
function spacingScore(gap: number | undefined) {
  if (gap === undefined || gap > 3) return 140;
  if (gap === 3) return 220;
  return gap <= 1 ? -1800 : -550;
}

export function compareExpansionCandidates(a: ExpansionCandidate,b: ExpansionCandidate) {
  return b.score-a.score || (b.ownedGap ?? 0)-(a.ownedGap ?? 0) || a.distance-b.distance
    || a.room.localeCompare(b.room) || a.home.localeCompare(b.home);
}
