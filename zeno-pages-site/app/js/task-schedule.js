/* Pure date/schedule helpers for ZENO task-occurrence integrity. */
(function attachZenoTaskSchedule(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZenoTaskSchedule = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createZenoTaskSchedule() {
  'use strict';

  function isDateKey(value) {
    if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function shiftDateKey(value, days) {
    if (!isDateKey(value) || !Number.isInteger(days)) return '';
    const date = new Date(value + 'T12:00:00.000Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function buildScheduleDates({ startDate, endDate, repeat = 'once', weekdays = [] } = {}) {
    if (!isDateKey(startDate)) return [];
    if (repeat !== 'daily' && repeat !== 'weekly') return [startDate];
    if (!isDateKey(endDate) || endDate < startDate) return [];

    const totalDays = Math.floor((Date.parse(endDate + 'T00:00:00.000Z') -
      Date.parse(startDate + 'T00:00:00.000Z')) / 86400000) + 1;
    if (totalDays < 1 || totalDays > 730) return [];

    const selectedDays = new Set(
      (Array.isArray(weekdays) && weekdays.length ? weekdays : [1, 2, 3, 4, 5])
        .map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6)
    );
    const dates = [];
    for (let offset = 0; offset < totalDays; offset++) {
      const dateKey = shiftDateKey(startDate, offset);
      const weekday = new Date(dateKey + 'T12:00:00.000Z').getUTCDay();
      if (repeat !== 'weekly' || selectedDays.has(weekday)) dates.push(dateKey);
    }
    return dates;
  }

  function dedupeOccurrences(records) {
    const unique = new Map();
    for (const occurrence of Array.isArray(records) ? records : []) {
      if (!occurrence || !occurrence.taskId || !isDateKey(occurrence.date)) continue;
      const key = String(occurrence.taskId) + '::' + occurrence.date;
      const previous = unique.get(key);
      if (!previous) {
        unique.set(key, occurrence);
        continue;
      }
      const previousTime = Date.parse(previous.updatedAt || '') || 0;
      const nextTime = Date.parse(occurrence.updatedAt || '') || 0;
      if (nextTime > previousTime || (nextTime === previousTime && occurrence.done && !previous.done)) {
        unique.set(key, occurrence);
      }
    }
    return Array.from(unique.values());
  }

  function planGoalTaskEdit(existingOccurrences, { startDate, endDate, repeat, weekdays, today } = {}) {
    const current = Array.isArray(existingOccurrences) ? existingOccurrences : [];
    if (repeat === 'once') {
      // Editing a one-time task must never create a second occurrence after its
      // original occurrence has been completed or has become historical.
      return {
        preserved: current.slice(),
        scheduledDates: current.length ? [] : buildScheduleDates({ startDate, repeat: 'once' })
      };
    }

    const preserved = current.filter(occurrence => occurrence.done || occurrence.date < today);
    const historicalDates = new Set(preserved.map(occurrence => occurrence.date));
    const scheduleStart = startDate < today ? today : startDate;
    const scheduledDates = buildScheduleDates({
      startDate: scheduleStart,
      endDate,
      repeat,
      weekdays
    }).filter(date => !historicalDates.has(date));

    return { preserved, scheduledDates };
  }

  return Object.freeze({
    isDateKey,
    shiftDateKey,
    buildScheduleDates,
    dedupeOccurrences,
    planGoalTaskEdit
  });
});
