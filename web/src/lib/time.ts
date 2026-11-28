export const IST_TZ = "Asia/Kolkata";

export function formatISTDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${day}`;
}

export function formatISTDayHeading(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const todayKey = formatISTDateKey(now);
  const tomorrowKey = formatISTDateKey(new Date(now.getTime() + 86400000));
  const targetKey = formatISTDateKey(d);
  const formatted = d.toLocaleDateString("en-IN", {
    timeZone: IST_TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (targetKey === todayKey) return `Today · ${formatted}`;
  if (targetKey === tomorrowKey) return `Tomorrow · ${formatted}`;
  return formatted;
}

function isMidnightUTC(d: Date): boolean {
  return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
}

export function formatISTTime(iso: string): string {
  const d = new Date(iso);
  if (isMidnightUTC(d)) return "Time TBD";
  const t = d.toLocaleTimeString("en-IN", {
    timeZone: IST_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${t.toUpperCase()} IST`;
}

export function formatISTDateTime(iso: string): string {
  const d = new Date(iso);
  if (isMidnightUTC(d)) {
    const datePart = d.toLocaleDateString("en-IN", {
      timeZone: IST_TZ,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `${datePart} · Time TBD`;
  }
  const dt = d.toLocaleString("en-IN", {
    timeZone: IST_TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${dt} IST`;
}

export function formatISTShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: IST_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
