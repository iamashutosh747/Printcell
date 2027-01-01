// Trend-line data for a figure card. Plain functions, so server pages and screens can both use them.
export type Point = { date: string; value: number };

/** A trend line needs at least two points. `since` names the first one, e.g. "Shrawan". */
export function trend(points: Point[], since: string, size: (n: number) => string = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 0 })) {
  if (points.length < 2) return undefined;
  const change = points[points.length - 1].value - points[0].value;
  const amount = size(Math.abs(change));
  return { points, text: `${change > 0 ? "Up " + amount : change < 0 ? "Down " + amount : "No change"} since ${since}` };
}
