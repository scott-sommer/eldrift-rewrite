export interface PatrolConfig { patrolBodyBudget: number }
export const patrolDefaults: Readonly<PatrolConfig> = Object.freeze({ patrolBodyBudget: 1600 });
export const patrolValidators: { [K in keyof PatrolConfig]: (value: unknown) => boolean } = {
  patrolBodyBudget: value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 5000,
};
