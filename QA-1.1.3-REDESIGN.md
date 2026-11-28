# ZENO 1.1.3 — Ember / Light redesign

This branch contains the 1.1.3 interface redesign layered over the existing ZENO application.

## Scope in this build
- Light-first warm-white workspace with obsidian text and ember-orange actions.
- Samurai artwork limited to selected Home and Focus surfaces; operational pages stay clean.
- Refined persistent sidebar, collapsed mode, top bar, cards, forms, dialogs and command palette.
- Smooth area transitions and consistent micro-interactions, with reduced-motion support.
- Rounded accessible select popovers while preserving native form controls as the data source of truth.
- Planner Month / Week / Day display modes, period navigation and Today action, reusing the existing calendar and task records.
- Insights line-chart markers hidden by default and revealed on hover, touch, or keyboard focus with a date/value tooltip.
- Existing IndexedDB model, task hierarchy, focus timer and service-worker update prompt preserved.
- New static quality checks for app references, service-worker precache files and release metadata.

## Release safety
Do not merge this branch to `main` until the manual checks below pass on an installed desktop PWA. The Pages workflow deploys from `main` only; pushes to this branch do not update users.

## Manual release checklist
- [ ] Open an existing installed app and confirm the Update ZENO prompt appears.
- [ ] Apply update; confirm reload completes and the workspace opens.
- [ ] Confirm projects, goals, tasks, occurrences, notes, focus sessions and settings remain present.
- [ ] Create, edit, complete and delete a personal task; verify Home and Planner stay in sync.
- [ ] Create and edit a goal task; verify Goal and Project progress.
- [ ] Test difficulty/priority menu with mouse, keyboard and touch; verify saved values.
- [ ] Test Planner Month, Week and Day modes, Today, previous/next period, filters and date selection.
- [ ] Test task repeat schedules and selected weekdays.
- [ ] Test Insights 7D / 30D / 90D, task/focus metrics and all chart modes.
- [ ] Confirm line-chart points are invisible until hover/tap/focus, and the tooltip is accurate.
- [ ] Start a focus timer, navigate to each workspace, return and verify the timer remains correct.
- [ ] Test Notes, Journey, Activity, Weekly Review, Settings, backup export and restore.
- [ ] Test offline open and reconnection; confirm no data loss or duplicate tasks.
- [ ] Test collapsed/expanded sidebar and narrow desktop window sizes.
- [ ] Check browser console for uncaught errors during the flow.
- [ ] Confirm service worker installs the new shell and future update checks still work.

## Known verification boundary
Automated checks cover JavaScript syntax, linked files, required DOM anchors, manifest parsing and service-worker precache paths. They do not replace interactive browser testing or the installed-app checklist above.
