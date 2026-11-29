import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const schedule = require("../zeno-pages-site/app/js/task-schedule.js");

assert.deepEqual(
  schedule.buildScheduleDates({ startDate: "2026-11-28", repeat: "once" }),
  ["2026-11-28"],
  "A one-time task must have exactly one scheduled date."
);

assert.deepEqual(
  schedule.buildScheduleDates({
    startDate: "2026-11-28",
    endDate: "2026-11-30",
    repeat: "daily"
  }),
  ["2026-11-28", "2026-11-29", "2026-11-30"],
  "Daily schedules must include each date through the exact inclusive end date."
);

assert.deepEqual(
  schedule.buildScheduleDates({
    startDate: "2026-11-23",
    endDate: "2026-11-29",
    repeat: "weekly",
    weekdays: [1, 3, 5]
  }),
  ["2026-11-23", "2026-11-25", "2026-11-27"],
  "Weekly schedules must include only selected weekdays inside the date window."
);

const completedYesterday = {
  id: "occ-yesterday",
  taskId: "task-once",
  date: "2026-11-28",
  done: true,
  completedAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:00:00.000Z"
};
const onceEdit = schedule.planGoalTaskEdit([completedYesterday], {
  startDate: "2026-11-28",
  endDate: "2026-11-28",
  repeat: "once",
  today: "2026-11-29"
});
assert.deepEqual(onceEdit.scheduledDates, [], "Editing a completed one-time task must not resurrect it today.");
assert.equal(onceEdit.preserved.length, 1, "Completed one-time history must be preserved.");

const expiredEdit = schedule.planGoalTaskEdit([completedYesterday], {
  startDate: "2026-11-01",
  endDate: "2026-11-28",
  repeat: "daily",
  weekdays: [],
  today: "2026-11-29"
});
assert.deepEqual(expiredEdit.scheduledDates, [], "Editing an expired repeat must not extend it past its end date.");

const activeEdit = schedule.planGoalTaskEdit([completedYesterday], {
  startDate: "2026-11-28",
  endDate: "2026-11-30",
  repeat: "daily",
  weekdays: [],
  today: "2026-11-29"
});
assert.deepEqual(activeEdit.scheduledDates, ["2026-11-29", "2026-11-30"], "An active daily task should keep only the remaining scheduled dates.");
assert.equal(activeEdit.preserved[0].date, "2026-11-28", "Yesterday's completed record must remain attached to yesterday.");

const duplicateRows = [
  { id: "old-pending", taskId: "task-1", date: "2026-11-28", done: false, updatedAt: "2026-11-28T08:00:00.000Z" },
  { id: "new-done", taskId: "task-1", date: "2026-11-28", done: true, updatedAt: "2026-11-28T09:00:00.000Z" },
  { id: "today", taskId: "task-1", date: "2026-11-29", done: false, updatedAt: "2026-11-29T08:00:00.000Z" }
];
const deduped = schedule.dedupeOccurrences(duplicateRows, [{ id: "task-1", repeat: "daily", startDate: "2026-11-28" }]);
assert.equal(deduped.length, 2, "Only one occurrence per task and date should remain.");
assert.equal(deduped.find(row => row.date === "2026-11-28").done, true, "The latest completion state must win.");
assert.ok(schedule.isDateKey("2026-11-29"), "Valid ISO date keys should be accepted.");
assert.ok(!schedule.isDateKey("2026-02-30"), "Impossible calendar dates should be rejected.");

const resurrectedOnceRows = [
  { id: "completed-yesterday", taskId: "task-once", date: "2026-11-28", done: true, updatedAt: "2026-11-28T10:00:00.000Z" },
  { id: "resurrected-today", taskId: "task-once", date: "2026-11-29", done: false, updatedAt: "2026-11-29T08:00:00.000Z" }
];
const oneTimeCleaned = schedule.dedupeOccurrences(resurrectedOnceRows, [
  { id: "task-once", repeat: "once", startDate: "2026-11-28" }
]);
assert.equal(oneTimeCleaned.length, 1, "A one-time task must have only one occurrence across all dates.");
assert.equal(oneTimeCleaned[0].id, "completed-yesterday", "When a one-time duplicate exists, preserve the completed historical record.");

const recurringDays = schedule.dedupeOccurrences([
  { id: "daily-yesterday", taskId: "daily-task", date: "2026-11-28", done: true },
  { id: "daily-today", taskId: "daily-task", date: "2026-11-29", done: false }
], [{ id: "daily-task", repeat: "daily", startDate: "2026-11-28" }]);
assert.equal(recurringDays.length, 2, "Distinct dates for a recurring task must remain separate scheduled occurrences.");


assert.deepEqual(
  schedule.buildScheduleDates({
    startDate: "2026-11-23",
    endDate: "2026-12-03",
    repeat: "weekly",
    weekdays: [1, 4]
  }),
  ["2026-11-23", "2026-11-26", "2026-11-30", "2026-12-03"],
  "A weekly goal schedule must repeat on selected weekdays through its goal end date, inclusive, and stop there."
);

console.log("PASS: ZENO task schedule regression checks (16 assertions).");
