/** Kotlin roundToInt: halves go up (towards +∞), same as Math.round. */
export const round = (v: number) => Math.round(v);

/** 1 618 with a narrow non-breaking space, like the Android app. */
export function int(v: number): string {
  const s = Math.abs(Math.round(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
  return (v < 0 ? "-" : "") + s;
}

export function signed(v: number): string {
  return (v > 0 ? "+" : v < 0 ? "-" : "") + int(Math.abs(v));
}

/** 1,25 / 0,5 / 2 */
export function dec(v: number, digits = 2): string {
  return (+v.toFixed(digits)).toString().replace(".", ",");
}

/** One digit after the comma: 11,5 / 16 */
export const ruDec = (v: number) => dec(v, 1);

export function liters(ml: number): string {
  return dec(ml / 1000) + " л";
}

/** 1 стакан, 2 стакана, 5 стаканов */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}