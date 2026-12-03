export function starAccentColor(stars: number): string {
  if (stars >= 6.5) return '#f43f5e';
  if (stars >= 5.0) return '#f59e0b';
  if (stars >= 3.5) return '#38bdf8';
  return '#34d399';
}
