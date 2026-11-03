export type GanttScale = 'week' | 'month' | 'quarter' | 'year';

export type GanttTick = {
  date: Date;
  left: number;
  label: string;
  title: string;
};

export type GanttTimeline = {
  start: Date;
  end: Date;
  startMs: number;
  spanMs: number;
  ticks: GanttTick[];
};

export function startOfGanttPeriod(value: number, scale: GanttScale): Date {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  if (scale === 'week') {
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  } else if (scale === 'month') {
    date.setDate(1);
  } else if (scale === 'quarter') {
    date.setDate(1);
    date.setMonth(Math.floor(date.getMonth() / 3) * 3);
  } else {
    date.setMonth(0, 1);
  }
  return date;
}

export function nextGanttPeriod(value: Date, scale: GanttScale): Date {
  const date = new Date(value);
  if (scale === 'week') date.setDate(date.getDate() + 7);
  else if (scale === 'month') date.setMonth(date.getMonth() + 1);
  else if (scale === 'quarter') date.setMonth(date.getMonth() + 3);
  else date.setFullYear(date.getFullYear() + 1);
  return date;
}

export function isoWeekInfo(value: Date): { week: number; year: number } {
  const date = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return {
    week: Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7),
    year: date.getUTCFullYear(),
  };
}

export function ganttPeriodLabel(value: Date, scale: GanttScale): { label: string; title: string } {
  if (scale === 'week') {
    const { week, year } = isoWeekInfo(value);
    return { label: `KW ${String(week).padStart(2, '0')}`, title: `Kalenderwoche ${week}, ${year}` };
  }
  if (scale === 'month') {
    const label = value.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
    return { label, title: value.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) };
  }
  if (scale === 'quarter') {
    const quarter = Math.floor(value.getMonth() / 3) + 1;
    return { label: `Q${quarter} ${String(value.getFullYear()).slice(-2)}`, title: `${quarter}. Quartal ${value.getFullYear()}` };
  }
  return { label: String(value.getFullYear()), title: String(value.getFullYear()) };
}

export function createGanttTimeline(minDate: number, maxDate: number, scale: GanttScale): GanttTimeline {
  const start = startOfGanttPeriod(minDate, scale);
  const end = nextGanttPeriod(startOfGanttPeriod(maxDate, scale), scale);
  const startMs = start.getTime();
  const spanMs = Math.max(end.getTime() - startMs, 86400000);
  const ticks: GanttTick[] = [];

  for (let cursor = new Date(start); cursor < end; cursor = nextGanttPeriod(cursor, scale)) {
    ticks.push({
      date: cursor,
      left: (cursor.getTime() - startMs) / spanMs * 100,
      ...ganttPeriodLabel(cursor, scale),
    });
  }

  return { start, end, startMs, spanMs, ticks };
}

export function getGanttBarPosition(
  start: number,
  finish: number,
  timeline: GanttTimeline,
  minWidth = 0,
): { left: number; width: number } {
  const left = Math.max(0, (start - timeline.startMs) / timeline.spanMs * 100);
  const width = Math.max(minWidth, (finish - start) / timeline.spanMs * 100);
  return { left, width: Math.min(width, 100 - left) };
}
