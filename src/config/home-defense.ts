export interface HomeDefenseConfig {
  homeDefenseEnabled: boolean;
  homeDefenseBodyBudget: number;
  homeDefenseMaximumUnits: number;
}

export const homeDefenseDefaults: Readonly<HomeDefenseConfig> = Object.freeze({
  homeDefenseEnabled: false,
  homeDefenseBodyBudget: 1600,
  homeDefenseMaximumUnits: 9,
});

function integer(value: unknown, maximum: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}

export const homeDefenseValidators: { [K in keyof HomeDefenseConfig]: (value: unknown) => boolean } = {
  homeDefenseEnabled: value => typeof value === 'boolean',
  homeDefenseBodyBudget: value => integer(value,5000),
  homeDefenseMaximumUnits: value => integer(value,9),
};
