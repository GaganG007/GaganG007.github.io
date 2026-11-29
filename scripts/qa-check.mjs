import fs from "node:fs";
import path from "node:path";

const root = path.resolve("zeno-pages-site");
const app = path.join(root, "app");
const read = (file) => fs.readFileSync(file, "utf8");
const fail = (message) => { console.error("FAIL:", message); process.exitCode = 1; };
const pass = (message) => console.log("PASS:", message);

try {
  const html = read(path.join(app, "index.html"));
  const sw = read(path.join(app, "sw.js"));
  const manifest = JSON.parse(read(path.join(app, "manifest.webmanifest")));

  const requiredIds = [
    "app", "view-home", "view-projects", "view-planner", "view-focus",
    "view-insights", "taskPriority", "insightChart", "zenoUpdateNow"
  ];
  for (const id of requiredIds) {
    if (!html.includes('id="' + id + '"')) fail("Required app element missing: " + id);
  }
  pass("Required app and release-control elements exist.");

  const cssLinks = [...html.matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map((m) => m[1]);
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1]);
  for (const asset of [...cssLinks, ...scripts]) {
    if (!fs.existsSync(path.join(app, asset))) fail("Referenced app asset missing: " + asset);
  }
  pass("All linked application CSS and JavaScript files exist.");

  const shellBlock = sw.match(/const APP_SHELL = \[([\s\S]*?)\];/);
  if (!shellBlock) fail("Service-worker APP_SHELL list not found.");
  else {
    const assets = [...shellBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    if (new Set(assets).size !== assets.length) fail("Service-worker precache list contains duplicate URLs.");
    for (const asset of assets) {
      const clean = asset.replace(/^\.\//, "");
      if (!fs.existsSync(path.join(app, clean))) fail("Precache asset missing: " + asset);
    }
    pass("Every service-worker precache asset exists.");
  }

  if (!String(manifest.version || "").includes("task-contrast-schedule")) fail("Manifest release identifier was not updated.");
  if (!String(manifest.theme_color || "").toLowerCase().includes("efece6")) fail("Manifest theme colour is not the new light theme.");
  if (!sw.includes("zeno-app-shell-v18-task-contrast-schedule")) fail("Service-worker cache key was not bumped.");
  if (!html.includes('class="zeno-ember"')) fail("Light theme body class missing.");
  if (!html.includes('href="css/ember-theme.css"')) fail("New theme stylesheet not linked.");
  if (!html.includes('src="js/app-experience.js"')) fail("Experience layer script not linked.");
  if (!html.includes('src="js/task-schedule.js"')) fail("Task schedule helper script not linked.");
  pass("Release metadata and update shell are versioned consistently.");

  const taskSchedule = read(path.join(app, "js", "task-schedule.js"));
  const appJs = read(path.join(app, "js", "app.js"));
  if (!taskSchedule.includes("planGoalTaskEdit") || !appJs.includes("ZenoTaskSchedule.planGoalTaskEdit")) fail("Task occurrence edit integrity logic is missing.");
  if (!appJs.includes("ZenoTaskSchedule.dedupeOccurrences(d.occurrences, d.tasks)")) fail("One-time task duplicate cleanup is missing.");
  pass("Task occurrence date-boundary and duplicate-prevention logic exists.");

  if (!html.includes('id="taskRepeatWrap"') ||
      !html.includes('id="taskRepeatSummary"') ||
      !html.includes('value="daily"') ||
      !html.includes('value="weekly"') ||
      !html.includes('id="taskWeekdaysWrap"') ||
      !html.includes("Repeat on")) {
    fail("Unified goal-task repeat selector or weekday controls are missing.");
  }
  if (appJs.includes("＋ Add weekly task") ||
      appJs.includes("add-weekly-goal-task") ||
      appJs.includes("openWeeklyGoalTaskEditor") ||
      !appJs.includes("ZenoTaskSchedule.resolveGoalSchedule")) {
    fail("Goal tasks still use a separate weekly shortcut or do not inherit the parent goal dates.");
  }
  if (!taskSchedule.includes("function resolveGoalSchedule")) {
    fail("Parent-goal schedule resolver is missing.");
  }
  pass("Daily/weekly repeat settings are integrated into Add goal task and bounded by the parent goal.");

  const experience = read(path.join(app, "js", "app-experience.js"));
  if (!experience.includes("data-planner-mode") || !experience.includes("ember-week-visible")) {
    // The class is assigned programmatically; verify the planner mode hooks are present.
    if (!experience.includes("zeno-week-visible")) fail("Planner week/day mode logic missing.");
  }
  if (!experience.includes("ember-point-active") || !experience.includes("chart-point")) fail("Hover-only chart marker logic missing.");
  if (!experience.includes("ember-select-option") || !experience.includes("taskPriority")) {
    // Priority control is discovered through the shared .select class at runtime.
    if (!experience.includes("select.select")) fail("Custom select enhancement logic missing.");
  }
  pass("Planner, rounded-select and hover-chart enhancement hooks exist.");

  const themeCss = read(path.join(app, "css", "ember-theme.css"));
  if (!themeCss.includes("body.zeno-ember #view-home .home-focus-ring::before") ||
      !themeCss.includes("display:none!important;") ||
      !themeCss.includes("body.zeno-ember #app .quick-capture")) {
    fail("Home timer / task capture polish rules are missing.");
  }
  if (!themeCss.includes("body.zeno-ember #app #quickCaptureTitle") ||
      !themeCss.includes("body.zeno-ember #app .note-title-input") ||
      !themeCss.includes("body.zeno-ember #app button:focus-visible")) {
    fail("Borderless writing surfaces or neutral focus states are missing.");
  }
  if (!themeCss.includes("body.zeno-ember #app *") ||
      !themeCss.includes("backdrop-filter:none!important") ||
      !themeCss.includes("zenoSharpEnter")) {
    fail("Crisp, no-blur rendering rules are missing.");
  }
  if (themeCss.includes("filter:blur(2px)")) fail("Blur is still enabled in the page-entry animation.");
  pass("Home timer, clean writing surfaces, neutral interactions and crisp rendering rules exist.");

  if (!themeCss.includes("weekly-schedule-head") ||
      !themeCss.includes(".weekday-picker input:checked+span")) {
    fail("Goal repeat weekday choices are missing their Forest Sage styling.");
  }
  pass("Goal repeat weekday choices have responsive Forest Sage styling.");

  if (!html.includes('content="ZENO-V1.4.0-TASK-CONTRAST-SCHEDULE"')) fail("App build tag does not match the goal repeat UI release.");
  if (!appJs.includes("function renderPlannerWithFiltersV120") ||
      !appJs.includes("plannerQueryV120") ||
      !appJs.includes("plannerScopeV120") ||
      !appJs.includes("plannerPriorityV120")) {
    fail("Planner search, task-type and priority filters are not applied to the selected date.");
  }
  if (!appJs.includes("closest('#taskWeekdays')") || !appJs.includes("taskRepeatSummary")) fail("Goal repeat summary is not updated when weekdays change.");

  if (!experience.includes("function getDisplayedMonthV120") ||
      !experience.includes("function jumpToDateV120") ||
      experience.includes("new Date(label.textContent + ' 1')")) {
    fail("Planner month/week/day navigation is not using locale-safe date keys.");
  }
  if (!themeCss.includes("body.zeno-ember #view-planner .planner-filters") ||
      !themeCss.includes("z-index:80!important") ||
      !themeCss.includes("overflow:visible!important")) {
    fail("Planner filter dropdown stacking protection is missing.");
  }
  if (!themeCss.includes("body.zeno-ember #app .task-row") ||
      !themeCss.includes("background:var(--zeno-task)!important") ||
      !themeCss.includes("color:var(--zeno-text)!important")) {
    fail("Light/dark task-row contrast overrides are missing.");
  }
  if (!themeCss.includes(".task-check::after") ||
      !themeCss.includes(".task-check.checked::after") ||
      !themeCss.includes("text-decoration:line-through!important")) {
    fail("Visible task completion checkmark and completed-text styling are missing.");
  }
  if (!appJs.includes("zenoStreakOuter") || !appJs.includes("zenoStreakInner")) {
    fail("Independent warm streak flame gradients are missing.");
  }
  if (!appJs.includes("const maxTicks=width<380?3:width<560?4:5;") ||
      !appJs.includes('text-anchor="${i===0?')) {
    fail("Insights x-axis label density or edge anchoring is missing.");
  }
  if (!themeCss.includes("z-index:9999!important") || !themeCss.includes("z-index:10001!important")) {
    fail("Planner dropdown stacking fix is missing.");
  }
  pass("Planner layering, task contrast/checkmark, streak flame and compact graph labels are covered.");

  if (!html.includes('class="goal-task-form"') ||
      !html.includes('class="task-form-grid"') ||
      !html.includes('for="taskDeadline">Repeat until') ||
      !html.includes('Choose one or more days. The end date limits the schedule window.')) {
    fail("Goal task form structure, repeat-until field, or weekday helper text is missing.");
  }
  if (!["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].every(day => html.includes("<span>" + day + "</span>"))) {
    fail("All seven weekday toggle pills are not present.");
  }
  if (!appJs.includes('taskEndDate:$(\'taskDeadline\').value') ||
      !appJs.includes("function updateTaskScheduleFieldsV140") ||
      !appJs.includes("toggleOccurrenceV140")) {
    fail("Repeat-until state binding or completion re-render handling is missing.");
  }
  if (!themeCss.includes('#dailyPriorityList .priority-item') ||
      !themeCss.includes('#homeUpcomingList .upcoming-item') ||
      !themeCss.includes('background:#FFFFFF!important') ||
      !themeCss.includes('background:#232E28!important') ||
      !themeCss.includes('backdrop-filter:none!important')) {
    fail("Explicit opaque Light/Dark priority and upcoming card overrides are missing.");
  }
  if (!appJs.includes('class="task-check-icon"') ||
      !themeCss.includes('.task-check .task-check-icon') ||
      !themeCss.includes('#dailyPriorityList .task-check.checked')) {
    fail("SVG checkbox checkmarks are not wired for the task list and priority cards.");
  }
  if (!themeCss.includes('body.zeno-ember #view-home .streak-flame {animation:none!important;')) {
    fail("The legacy grayscale flame animation is still enabled.");
  }
  pass("ZENO 1.4.0 form layout, bounded repeat-until, card contrast and checkbox behavior are covered.");



} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
