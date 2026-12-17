export interface HomeDefenseConfig {
  homeDefenseEnabled: boolean;
  homeDefenseRampartsEnabled: boolean;
  homeDefenseBodyBudget: number;
  homeDefenseBoostTier: 0 | 1 | 2 | 3;
  homeDefenseBoostTimeout: number;
  homeDefenseMaximumUnits: number;
}

export const homeDefenseDefaults: Readonly<HomeDefenseConfig> = Object.freeze({
  homeDefenseEnabled: false,
  homeDefenseRampartsEnabled: true,
  homeDefenseBodyBudget: 1600,
  homeDefenseBoostTier: 0,
  homeDefenseBoostTimeout: 25,
  homeDefenseMaximumUnits: 9,
});

function integer(value: unknown, maximum: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}

export const homeDefenseValidators: { [K in keyof HomeDefenseConfig]: (value: unknown) => boolean } = {
  homeDefenseEnabled: value => typeof value === 'boolean',
  homeDefenseRampartsEnabled: value => typeof value === 'boolean',
  homeDefenseBodyBudget: value => integer(value,5000),
  homeDefenseBoostTier: value => integer(value,3),
  homeDefenseBoostTimeout: value => integer(value,1500) && Number(value) >= 1,
  homeDefenseMaximumUnits: value => integer(value,9),
};
