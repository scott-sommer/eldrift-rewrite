export type MissionRole = 'D' | 'H' | 'M' | 'R' | 'S' | 'C' | 'K' | 'T' | 'L';
export interface MissionFormation { width: number; units: readonly MissionRole[]; train: readonly MissionRole[] }

const legacy: Readonly<Record<string,{ width: number; units: string; train: string }>> = {
  dh: { width: 1,units: 'DH',train: 'DH' },dhf: { width: 2,units: 'DH',train: 'DH' },
  dh2: { width: 2,units: 'DDHH',train: 'DHDH' },dh2f: { width: 4,units: 'DDHH',train: 'DHDH' },
  sa: { width: 2,units: 'MMHH',train: 'MHMH' },saf: { width: 4,units: 'MHMH',train: 'MHMH' },
  nsf: { width: 6,units: 'HHDHHM',train: 'HDHHMH' },ns: { width: 3,units: 'DMHHHH',train: 'HDHHMH' },
  sss: { width: 5,units: 'RHDHR',train: 'RHRHD' },mss: { width: 3,units: 'DRDHRH',train: 'RHRDHD' },
  lss: { width: 5,units: 'RDDDRRHHHR',train: 'RHRRHRDHDD' },
};

export function missionFormation(id: string): MissionFormation | undefined {
  if (!Object.hasOwn(legacy,id)) return undefined;
  const preset = legacy[id]!;
  return { width: preset.width,units: [...preset.units] as MissionRole[],train: [...preset.train] as MissionRole[] };
}
