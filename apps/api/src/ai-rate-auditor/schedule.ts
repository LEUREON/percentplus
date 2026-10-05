import type { AiAuditorSchedule } from "@bank-scanner/contracts/ai-rate-auditor";

export function localDateTime(date: Date, timeZone = "Europe/Moscow") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    time: `${value("hour")}:${value("minute")}`
  };
}

function eligible(schedule: AiAuditorSchedule, date: string) {
  if (schedule.startDate && date < schedule.startDate) return false;
  if (schedule.endDate && date > schedule.endDate) return false;
  const day = new Date(`${date}T12:00:00Z`);
  if (schedule.frequency === "weekly") return schedule.daysOfWeek.includes(day.getUTCDay() || 7);
  if (schedule.frequency === "monthly") {
    const last = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
    return day.getUTCDate() === Math.min(schedule.dayOfMonth, last);
  }
  return true;
}

// Catch up once on the same local day after downtime, without replaying an old backlog.
export function dueScheduleKey(schedule: AiAuditorSchedule, now = new Date()): string | null {
  if (!schedule.enabled) return null;
  const local = localDateTime(now, schedule.timezone);
  return eligible(schedule, local.date) && local.time >= schedule.timeOfDay ? local.date : null;
}

export function nextScheduleTime(schedule: AiAuditorSchedule, now = new Date()): Date | null {
  if (!schedule.enabled) return null;
  const zone = schedule.timezone ?? "Europe/Moscow";
  const today = localDateTime(now, zone).date;
  const first = schedule.startDate && schedule.startDate > today ? schedule.startDate : today;
  for (let offset = 0; offset < 370; offset++) {
    const calendar = new Date(`${first}T12:00:00Z`);
    calendar.setUTCDate(calendar.getUTCDate() + offset);
    const date = calendar.toISOString().slice(0, 10);
    if (schedule.endDate && date > schedule.endDate) return null;
    if (!eligible(schedule, date)) continue;
    const desired = Date.parse(`${date}T${schedule.timeOfDay}:00Z`);
    let candidate = new Date(desired);
    for (let i = 0; i < 4; i++) {
      const local = localDateTime(candidate, zone);
      const delta = desired - Date.parse(`${local.date}T${local.time}:00Z`);
      if (!delta) break;
      candidate = new Date(candidate.getTime() + delta);
    }
    const local = localDateTime(candidate, zone);
    if (local.date === date && local.time === schedule.timeOfDay && candidate > now)
      return candidate;
  }
  return null;
}
