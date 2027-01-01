/**
 * Removes floating-point noise, so that 0.55 - 0.3 is 0.25 and an exact fit
 * counts as one. A billionth of an inch is far below anything a saw can do, so
 * this never acts as a tolerance.
 */
export const roundLengthIn = (valueIn: number): number => Number(valueIn.toFixed(9));
