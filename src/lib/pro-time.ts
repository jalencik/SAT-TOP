// Tashkent is UTC+5 all year (no summer time), so a date and a clock time
// typed in Tashkent become one instant by taking five hours off.
export function fromTashkentLocal(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const ms = Date.parse(`${date}T${time}:00+05:00`);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** The other way, for the admin form: an instant as Tashkent date and time. */
export function toTashkentLocal(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(Date.parse(iso) + 5 * 60 * 60 * 1000).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}
