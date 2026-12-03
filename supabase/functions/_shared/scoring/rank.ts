// Rarity helpers: percentile → z-score (bell curve), Hunter Rank.

export type HunterRank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'National';

/** percentile in [0,1] = share of active players with LOWER total PP. position is 1-based. */
export function hunterRank(percentile: number, position: number | null): HunterRank {
  if (position != null && position <= 10 && percentile >= 0.99) return 'National';
  if (percentile >= 0.99) return 'S';
  if (percentile >= 0.95) return 'A';
  if (percentile >= 0.85) return 'B';
  if (percentile >= 0.65) return 'C';
  if (percentile >= 0.4) return 'D';
  return 'E';
}

/** Inverse standard normal CDF (Acklam's approximation). */
export function percentileToZ(p: number): number {
  const q0 = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (q0 < pl) {
    const q = Math.sqrt(-2 * Math.log(q0));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (q0 > 1 - pl) {
    const q = Math.sqrt(-2 * Math.log(1 - q0));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = q0 - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export const normalPdf = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
