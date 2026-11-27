const DAY = 86400000;

export function parse(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}
export function format(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
export function todayIso(): string {
  const n = new Date();
  return format(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
}
export function diffDays(a: string, b: string): number {
  return Math.round((parse(b) - parse(a)) / DAY);
}
export function addDays(iso: string, n: number): string {
  return format(parse(iso) + n * DAY);
}
export function isWeekend(iso: string): boolean {
  const d = new Date(parse(iso)).getUTCDay();
  return d === 0 || d === 6;
}
export function monthLabel(iso: string): string {
  return new Date(parse(iso)).toLocaleString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
export function dayNum(iso: string): number {
  return new Date(parse(iso)).getUTCDate();
}
export function weekdayLetter(iso: string): string {
  return new Date(parse(iso)).toLocaleString("en", {
    weekday: "narrow",
    timeZone: "UTC",
  });
}
/** First day of the month `offset` months from the month of iso. */
export function monthStart(iso: string, offset: number): string {
  const d = new Date(parse(iso));
  return format(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
}
