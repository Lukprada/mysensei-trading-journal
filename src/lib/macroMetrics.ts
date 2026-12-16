export interface DatedValue {
  date: string;
  value: number;
}

export interface TreasuryObservation {
  date: string;
  twoYear: number;
  tenYear: number;
}

export interface RollingAveragePoint extends DatedValue {
  average: number;
}

export interface TreasurySpreadPoint {
  date: string;
  spread: number;
}

export function calculateRollingAverage(
  observations: DatedValue[],
  windowSize = 4,
): RollingAveragePoint[] {
  if (!Number.isInteger(windowSize) || windowSize < 1) return [];

  const sorted = [...observations]
    .filter((point) => point.date && Number.isFinite(point.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  const result: RollingAveragePoint[] = [];

  for (let index = windowSize - 1; index < sorted.length; index += 1) {
    const window = sorted.slice(index - windowSize + 1, index + 1);
    result.push({
      date: sorted[index].date,
      value: sorted[index].value,
      average: window.reduce((sum, point) => sum + point.value, 0) / windowSize,
    });
  }

  return result;
}

export function calculateTreasurySpread(observations: TreasuryObservation[]): TreasurySpreadPoint[] {
  return observations
    .filter((point) => point.date && Number.isFinite(point.twoYear) && Number.isFinite(point.tenYear))
    .map((point) => ({ date: point.date, spread: point.tenYear - point.twoYear }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function parseSourceUrls(value: string): string[] {
  return value
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter((item) => {
      try {
        const url = new URL(item);
        return url.protocol === "https:" || url.protocol === "http:";
      } catch {
        return false;
      }
    });
}