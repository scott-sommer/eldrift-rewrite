interface Tile { x: number; y: number }
export interface DefenderPosition extends Tile { id: string; range: 1 | 3 }
export interface RampartPost extends Tile { id: string; hits: number; occupant?: string }

interface Candidate { post: RampartPost; coverage: number; distance: number }

export function assignRampartPosts(defenders: readonly DefenderPosition[],posts: readonly RampartPost[],threats: readonly Tile[]) {
  const fixed = new Map<string,string>(), occupied = new Set<string>();
  const choices = new Map<string,Candidate[]>();
  for (const defender of defenders) {
    const candidates = candidatesFor(defender,posts,threats);
    const held = candidates.find(({ post }) => post.occupant === defender.id);
    if (held) {
      fixed.set(held.post.id,defender.id);
      occupied.add(defender.id);
    } else choices.set(defender.id,candidates);
  }
  const assignments = new Map<string,string>();
  const ordered = [...defenders].filter(unit => !occupied.has(unit.id))
    .sort((a,b) => a.range-b.range || choices.get(a.id)!.length-choices.get(b.id)!.length || a.id.localeCompare(b.id));
  for (const unit of ordered) assign(unit.id,choices,assignments,new Set());
  return new Map([...fixed,...assignments].map(([post,unit]) => [unit,post]));
}

function candidatesFor(unit: DefenderPosition,posts: readonly RampartPost[],threats: readonly Tile[]): Candidate[] {
  const candidates: Candidate[] = [];
  for (const post of posts) {
    if (post.occupant && post.occupant !== unit.id) continue;
    const coverage = threats.reduce((total,threat) => total+weight(post,threat,unit.range),0);
    if (coverage) candidates.push({ post,coverage,distance: distance(unit,post) });
  }
  return candidates.sort((a,b) => b.coverage-a.coverage || a.distance-b.distance || b.post.hits-a.post.hits || a.post.id.localeCompare(b.post.id));
}

function assign(unit: string,choices: ReadonlyMap<string,readonly Candidate[]>,assignments: Map<string,string>,seen: Set<string>): boolean {
  for (const { post } of choices.get(unit) ?? []) {
    if (seen.has(post.id)) continue;
    seen.add(post.id);
    const previous = assignments.get(post.id);
    if (previous && !assign(previous,choices,assignments,seen)) continue;
    assignments.set(post.id,unit);
    return true;
  }
  return false;
}

function distance(a: Tile,b: Tile) { return Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)); }
function weight(post: Tile,threat: Tile,range: number) {
  const separation = distance(post,threat);
  return separation <= range ? 4-separation : 0;
}
