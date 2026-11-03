import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGanttTimeline,
  getGanttBarPosition,
  ganttPeriodLabel,
  isoWeekInfo,
  type GanttScale,
} from './gantt-calendar.ts';

function localDate(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day).getTime();
}

function localDateKey(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

test('ISO-Wochen behalten die ISO-Jahreszuordnung über den Jahreswechsel', () => {
  const week53 = new Date(2020, 11, 28);
  const week1 = new Date(2021, 0, 4);

  assert.deepEqual(isoWeekInfo(week53), { week: 53, year: 2020 });
  assert.deepEqual(isoWeekInfo(new Date(2021, 0, 1)), { week: 53, year: 2020 });
  assert.deepEqual(isoWeekInfo(week1), { week: 1, year: 2021 });
  assert.deepEqual(ganttPeriodLabel(week53, 'week'), {
    label: 'KW 53',
    title: 'Kalenderwoche 53, 2020',
  });
  assert.deepEqual(ganttPeriodLabel(week1, 'week'), {
    label: 'KW 01',
    title: 'Kalenderwoche 1, 2021',
  });

  const timeline = createGanttTimeline(localDate(2020, 12, 30), localDate(2021, 1, 4), 'week');
  assert.deepEqual(timeline.ticks.map(tick => tick.label), ['KW 53', 'KW 01']);
  assert.deepEqual(timeline.ticks.map(tick => tick.title), [
    'Kalenderwoche 53, 2020',
    'Kalenderwoche 1, 2021',
  ]);
});

test('Quartals- und Jahresachsen führen Grenztermine als passende Tick-Position', () => {
  const quarterTimeline = createGanttTimeline(localDate(2024, 5, 31), localDate(2024, 7, 1), 'quarter');
  assert.deepEqual(quarterTimeline.ticks.map(tick => localDateKey(tick.date)), [
    '2024-04-01',
    '2024-07-01',
  ]);
  assert.deepEqual(quarterTimeline.ticks.map(tick => tick.label), ['Q2 24', 'Q3 24']);

  const yearTimeline = createGanttTimeline(localDate(2024, 11, 1), localDate(2025, 1, 1), 'year');
  assert.deepEqual(yearTimeline.ticks.map(tick => localDateKey(tick.date)), [
    '2024-01-01',
    '2025-01-01',
  ]);
  assert.deepEqual(yearTimeline.ticks.map(tick => tick.label), ['2024', '2025']);
});

test('Terminenden genau auf Periodenstarts fluchten für alle vier Zeitskalen mit der Achse', () => {
  const cases: Array<{ scale: GanttScale; start: number; finish: number; boundary: string }> = [
    { scale: 'week', start: localDate(2024, 1, 3), finish: localDate(2024, 1, 8), boundary: '2024-01-08' },
    { scale: 'month', start: localDate(2024, 1, 15), finish: localDate(2024, 2, 1), boundary: '2024-02-01' },
    { scale: 'quarter', start: localDate(2024, 2, 15), finish: localDate(2024, 4, 1), boundary: '2024-04-01' },
    { scale: 'year', start: localDate(2024, 10, 1), finish: localDate(2025, 1, 1), boundary: '2025-01-01' },
  ];

  for (const { scale, start, finish, boundary } of cases) {
    const timeline = createGanttTimeline(start, finish, scale);
    const boundaryTick = timeline.ticks.find(tick => localDateKey(tick.date) === boundary);
    assert.ok(boundaryTick, `${scale}: der Periodenstart ${boundary} muss als Tick vorhanden sein`);

    const bar = getGanttBarPosition(start, finish, timeline);
    assert.ok(Math.abs(bar.left + bar.width - boundaryTick.left) < 1e-9, `${scale}: das Balkenende muss auf dem Tick liegen`);
    assert.ok(timeline.end.getTime() > finish, `${scale}: die Achse muss den Grenz-Tick einschließen`);
    assert.equal(timeline.ticks.at(-1)?.left, (timeline.ticks.at(-1)!.date.getTime() - timeline.startMs) / timeline.spanMs * 100);
  }
});

test('Monats- und Wochenintervalle überspringen keinen Kalenderwechsel', () => {
  const monthTimeline = createGanttTimeline(localDate(2023, 12, 15), localDate(2024, 2, 1), 'month');
  assert.deepEqual(monthTimeline.ticks.map(tick => localDateKey(tick.date)), [
    '2023-12-01',
    '2024-01-01',
    '2024-02-01',
  ]);

  const weekTimeline = createGanttTimeline(localDate(2024, 2, 28), localDate(2024, 3, 4), 'week');
  assert.deepEqual(weekTimeline.ticks.map(tick => localDateKey(tick.date)), [
    '2024-02-26',
    '2024-03-04',
  ]);
});
