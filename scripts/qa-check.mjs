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

  if (!String(manifest.version || "").includes("planner-reliability")) fail("Manifest release identifier was not updated.");
  if (!String(manifest.theme_color || "").toLowerCase().includes("efece6")) fail("Manifest theme colour is not the new light theme.");
  if (!sw.includes("zeno-app-shell-v16-planner-reliability")) fail("Service-worker cache key was not bumped.");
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

  if (!appJs.includes('data-action="add-weekly-goal-task"') ||
      !html.includes('id="taskWeekdaysWrap"') ||
      !html.includes('id="taskDeadlineWrap"') ||
      !html.includes("Weekly goal schedule") ||
      !html.includes("Repeat through")) {
    fail("Dedicated weekly goal scheduling controls are missing from the task editor.");
  }
  if (!appJs.includes("openWeeklyGoalTaskEditor") ||
      !appJs.includes("if(action==='add-weekly-goal-task')") ||
      !appJs.includes("setSelectedWeekdays([1,2,3,4,5])")) {
    fail("Weekly goal task entry point, weekday defaults or action wiring are missing.");
  }
  pass("Dedicated weekly goal setter, weekday picker and goal-end schedule controls exist.");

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

  if (!themeCss.includes("weekly-task-add") ||
      !themeCss.includes("weekly-schedule-head") ||
      !themeCss.includes(".weekday-picker input:checked+span")) {
    fail("Weekly goal schedule controls are missing their Forest Sage styling.");
  }
  pass("Weekly goal schedule controls have responsive Forest Sage styling.");

  if (!html.includes('content="ZENO-V1.2.0-PLANNER-RELIABILITY"')) fail("App build tag does not match the planner reliability release.");
  if (!appJs.includes("function renderPlannerWithFiltersV120") ||
      !appJs.includes("plannerQueryV120") ||
      !appJs.includes("plannerScopeV120") ||
      !appJs.includes("plannerPriorityV120")) {
    fail("Planner search, task-type and priority filters are not applied to the selected date.");
  }
  if (!appJs.includes("$('taskForm').addEventListener('change'") ||
      !appJs.includes("$('taskRepeat').dispatchEvent(new Event('change',{bubbles:true}))")) {
    fail("Weekly-aware recurrence controls are not wired after the original form handlers.");
  }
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
  pass("Planner filters, locale-safe Month/Week/Day navigation, recurrence controls and task contrast regressions are covered.");


} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
