import { validBoostRoles } from '../../config/lab-boost-roles';
import type { LabBoostRole } from '../../config/lab-boost-roles';
import type { OperatorLabFact } from './labs';

export type LegacyBoostBuffers = Pick<LabBoostRole,'mineral' | 'energy'>;
interface PreviewOptions {
  buffers: LegacyBoostBuffers;
  labs: readonly OperatorLabFact[];
  current: readonly LabBoostRole[];
  supported(resource: string): boolean;
  allowed(role: LabBoostRole): boolean;
}
interface Review { index: number; reason: string }
interface Preview {
  candidates: LabBoostRole[];
  regenerate: number[];
  review: Review[];
}
function record(value: unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function validBuffers({ mineral,energy }: LegacyBoostBuffers): boolean {
  return Number.isSafeInteger(mineral) && mineral >= 0 && mineral <= 3000
    && Number.isSafeInteger(energy) && energy >= 0 && energy <= 2000;
}

/** The legacy cache supplies the lab and compound, while the operator supplies explicit buffer targets. */
export function previewLegacyBoostRoles(value: unknown, options: PreviewOptions) {
  if (!options.buffers || !validBuffers(options.buffers)) throw new Error('Invalid boost buffer targets');
  const preview: Preview = { candidates: [],regenerate: [],review: [] };
  if (value === undefined) return { ...preview,status: 'empty' as const };
  if (!Array.isArray(value) || value.length > 10) return {
    ...preview,status: 'review' as const,review: [{ index: -1,reason: 'invalid-lab-cache' }],
  };
  const repeated = duplicateLabIds(value);
  value.forEach((entry,index) => classify(entry,index,repeated,options,preview));
  if (preview.review.length) return { ...preview,status: 'review' as const };
  if (!preview.candidates.length) return { ...preview,status: 'empty' as const };
  const incoming = new Set(preview.candidates.map(role => role.lab));
  const roles = [...options.current.filter(role => !incoming.has(role.lab)).map(role => ({ ...role })),...preview.candidates];
  if (!validBoostRoles(roles)) return { ...preview,status: 'review' as const,review: [{ index: -1,reason: 'invalid-combined-roles' }] };
  return { ...preview,status: 'ready' as const,patch: { labBoostRoles: roles } };
}

function duplicateLabIds(entries: readonly unknown[]): Set<string> {
  const seen = new Set<string>(), repeated = new Set<string>();
  for (const entry of entries) {
    if (!record(entry) || typeof entry.labId !== 'string') continue;
    if (seen.has(entry.labId)) repeated.add(entry.labId);
    seen.add(entry.labId);
  }
  return repeated;
}

function classify(entry: unknown,index: number,repeated: ReadonlySet<string>,options: PreviewOptions,preview: Preview): void {
  const result = roleFor(entry,repeated,options);
  if (result === 'regenerate') preview.regenerate.push(index);
  else if (typeof result === 'string') preview.review.push({ index,reason: result });
  else preview.candidates.push(result);
}

function roleFor(entry: unknown,repeated: ReadonlySet<string>,options: PreviewOptions): LabBoostRole | string {
  if (!record(entry) || typeof entry.labId !== 'string' || !entry.labId) return 'invalid-role';
  if (repeated.has(entry.labId)) return 'duplicate-lab';
  if (entry.labType === 'I' || entry.labType === 'O') return 'regenerate';
  if (entry.labType !== 'B' || typeof entry.type !== 'string' || !options.supported(entry.type)) return 'unsupported-boost-role';
  return liveRole(entry.labId,entry.type,options);
}

function liveRole(lab: string,resource: string,options: PreviewOptions): LabBoostRole | string {
  if (!options.labs.some(item => item.id === lab && item.active)) return 'lab-unavailable';
  const role = { lab,resource,mineral: options.buffers.mineral,energy: options.buffers.energy };
  if (!options.allowed(role)) return 'protected-lab';
  const current = options.current.find(item => item.lab === role.lab);
  if (current && (current.resource !== role.resource || current.mineral !== role.mineral || current.energy !== role.energy)) return 'configured-role-conflict';
  return role;
}
