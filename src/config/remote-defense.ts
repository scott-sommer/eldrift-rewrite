export interface RemoteDefenseConfig {
  remoteDefenseEnabled: boolean;
  remoteDefenseBodyBudget: number;
  remoteDefenseMaximumUnits: number;
  remoteDefenseIntelLifetime: number;
}

export const remoteDefenseDefaults: Readonly<RemoteDefenseConfig> = Object.freeze({
  remoteDefenseEnabled: false,
  remoteDefenseBodyBudget: 1400,
  remoteDefenseMaximumUnits: 3,
  remoteDefenseIntelLifetime: 1500,
});

function integer(value: unknown, minimum: number, maximum: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

export const remoteDefenseValidators: { [K in keyof RemoteDefenseConfig]: (value: unknown) => boolean } = {
  remoteDefenseEnabled: value => typeof value === 'boolean',
  remoteDefenseBodyBudget: value => integer(value,0,5000),
  remoteDefenseMaximumUnits: value => integer(value,0,3),
  remoteDefenseIntelLifetime: value => integer(value,1,10000),
};
