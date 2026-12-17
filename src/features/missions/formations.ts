export type MissionRole = 'D' | 'H' | 'M' | 'R' | 'S' | 'C';
export interface MissionFormation { width: number; units: readonly MissionRole[] }

const legacy: Readonly<Record<string,{ width: number; units: string }>> = {
  dh: { width: 1,units: 'DH' },dhf: { width: 2,units: 'DH' },
  dh2: { width: 2,units: 'DDHH' },dh2f: { width: 4,units: 'DDHH' },
  sa: { width: 2,units: 'MMHH' },saf: { width: 4,units: 'MHMH' },
  nsf: { width: 6,units: 'HHDHHM' },ns: { width: 3,units: 'DMHHHH' },
  sss: { width: 5,units: 'RHDHR' },mss: { width: 3,units: 'DRDHRH' },
  lss: { width: 5,units: 'RDDDRRHHHR' },
};

export function missionFormation(id: string): MissionFormation | undefined {
  if (!Object.hasOwn(legacy,id)) return undefined;
  const preset = legacy[id]!;
  return { width: preset.width,units: [...preset.units] as MissionRole[] };
}
