export interface EquityPoint {
  x: number;
  y: number;
  value: number;
}

interface EquityScale {
  width: number;
  height: number;
  min?: number;
  max?: number;
  paddingX?: number;
  paddingY?: number;
}

export function getEquityPoints(
  values: readonly number[],
  {
    width,
    height,
    min = Math.min(0, ...values),
    max = Math.max(0, ...values),
    paddingX = 0,
    paddingY = 0,
  }: EquityScale,
): EquityPoint[] {
  const range = max - min || 1;
  const innerWidth = Math.max(0, width - paddingX * 2);
  const innerHeight = Math.max(0, height - paddingY * 2);
  const denominator = Math.max(1, values.length - 1);

  return values.map((value, index) => ({
    x: paddingX + (index / denominator) * innerWidth,
    y: paddingY + ((max - value) / range) * innerHeight,
    value,
  }));
}

export function toLinePath(points: readonly EquityPoint[]): string {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");
}

export function toAreaPath(points: readonly EquityPoint[], baseline: number): string {
  if (points.length === 0) return "";

  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];

  return `${toLinePath(points)} L ${lastPoint.x.toFixed(2)} ${baseline.toFixed(2)} L ${firstPoint.x.toFixed(2)} ${baseline.toFixed(2)} Z`;
}
