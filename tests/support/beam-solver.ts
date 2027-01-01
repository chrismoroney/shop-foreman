/**
 * A small beam solver for checking the app's formulas. It shares no code or
 * method with src/domain: that solves for moments with the three-moment
 * equation, while this solves for movements with the stiffness method.
 *
 * The beam is cut at every rod. Each cut and each end has two unknowns, its
 * movement (downward positive) and its slope. Each piece of length h resists
 * them with the standard beam stiffness matrix, and an even load w on it acts
 * as w h / 2 and +-w h^2 / 12 at its two ends. Rods can't move but can turn.
 */
export function solveEndMovements(
  lengthIn: number,
  rodsIn: readonly number[],
  wLbPerIn: number,
  stiffnessLbIn2: number,
): { leftIn: number; rightIn: number } {
  const cuts = [...new Set([0, ...rodsIn, lengthIn])].sort((a, b) => a - b);
  const size = 2 * cuts.length;
  // One row per unknown, with the load in the last column.
  const rows = Array.from({ length: size }, () => new Array<number>(size + 1).fill(0));

  cuts.slice(1).forEach((right, piece) => {
    const h = right - cuts[piece]!;
    const k = stiffnessLbIn2 / h ** 3;
    const stiffness = [
      [12, 6 * h, -12, 6 * h],
      [6 * h, 4 * h * h, -6 * h, 2 * h * h],
      [-12, -6 * h, 12, -6 * h],
      [6 * h, 2 * h * h, -6 * h, 4 * h * h],
    ];
    const load = [h / 2, (h * h) / 12, h / 2, (-h * h) / 12];
    for (let i = 0; i < 4; i++) {
      const row = rows[2 * piece + i]!;
      for (let j = 0; j < 4; j++) row[2 * piece + j]! += k * stiffness[i]![j]!;
      row[size]! += wLbPerIn * load[i]!;
    }
  });

  // Replace the force balance at each rod with "movement = 0".
  cuts.forEach((xIn, i) => {
    if (rodsIn.includes(xIn)) rows[2 * i] = rows[2 * i]!.map((_, j) => (j === 2 * i ? 1 : 0));
  });

  // Gauss-Jordan elimination, always pivoting on the largest value left.
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let i = column + 1; i < size; i++) {
      if (Math.abs(rows[i]![column]!) > Math.abs(rows[pivot]![column]!)) pivot = i;
    }
    [rows[column], rows[pivot]] = [rows[pivot]!, rows[column]!];
    const top = rows[column]!;
    rows.forEach((row, i) => {
      if (i === column) return;
      const factor = row[column]! / top[column]!;
      for (let j = column; j <= size; j++) row[j]! -= factor * top[j]!;
    });
  }
  const movement = (i: number) => rows[2 * i]![size]! / rows[2 * i]![2 * i]!;
  return { leftIn: movement(0), rightIn: movement(cuts.length - 1) };
}
