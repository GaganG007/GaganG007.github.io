/* ZENO 1.1.3 experience layer — progressive UI enhancements.
   The existing app remains the source of truth for task data and rendering. */
(function () {
  'use strict';
  if (window.ZENO_ALLOW_WORKSPACE !== true) return;
  document.body.classList.add('zeno-ember');

  function safeStorageGet(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch (_) { return fallback; }
  }
  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (_) {}
  }

  function applyTheme(theme) {
    var dark = theme === 'dark';
    document.body.dataset.theme = dark ? 'dark' : 'light';
    var button = document.getElementById('themeToggle');
    if (button) {
      button.textContent = dark ? 'Light mode' : 'Dark mode';
      button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#111714' : '#EFECE6';
  }
  var savedTheme = safeStorageGet('zeno.theme', 'light');
  applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
  var themeButton = document.getElementById('themeToggle');
  if (themeButton) themeButton.addEventListener('click', function () {
    var next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    safeStorageSet('zeno.theme', next);
    applyTheme(next);
  });

  /* Rounded, accessible select popovers. Native select values remain canonical. */
  var enhancedSelects = new WeakSet();
  var selectId = 0;
  function enhanceSelect(select) {
    if (!select || enhancedSelects.has(select) || select.required || select.multiple) return;
    enhancedSelects.add(select);
    selectId += 1;
    var label = select.id ? document.querySelector('label[for="' + CSS.escape(select.id) + '"]') : null;
    var wrapper = document.createElement('div');
    wrapper.className = 'ember-select';
    wrapper.dataset.sourceId = select.id || ('select-' + selectId);
    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ember-select-trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'ember-select-list-' + selectId);
    if (label) {
      if (!label.id) label.id = 'ember-select-label-' + selectId;
      trigger.setAttribute('aria-labelledby', label.id);
      label.addEventListener('click', function (event) {
        event.preventDefault();
        trigger.focus();
      });
    } else {
      trigger.setAttribute('aria-label', select.getAttribute('aria-label') || select.name || 'Choose an option');
    }
    var value = document.createElement('span');
    value.className = 'ember-select-value';
    var chevron = document.createElement('span');
    chevron.className = 'ember-select-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    trigger.append(value, chevron);
    var menu = document.createElement('div');
    menu.className = 'ember-select-menu';
    menu.id = 'ember-select-list-' + selectId;
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    wrapper.append(trigger, menu);
    select.classList.add('ember-select-source');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.insertAdjacentElement('afterend', wrapper);

    function update() {
      var option = select.options[select.selectedIndex];
      value.textContent = option ? option.textContent.trim() : 'Choose…';
      trigger.disabled = !!select.disabled;
      wrapper.hidden = !!select.closest('.hidden');
      menu.replaceChildren();
      Array.prototype.forEach.call(select.options, function (item) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'ember-select-option';
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(item.value === select.value));
        button.disabled = !!item.disabled;
        var text = document.createElement('span');
        text.textContent = item.textContent.trim();
        var check = document.createElement('span');
        check.className = 'ember-select-check';
        check.textContent = '✓';
        check.setAttribute('aria-hidden', 'true');
        button.append(text, check);
        button.addEventListener('click', function () {
          if (item.disabled) return;
          select.value = item.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          update();
          closeAll();
          trigger.focus();
        });
        menu.appendChild(button);
      });
    }
    function close() {
      wrapper.classList.remove('is-open', 'opens-up');
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    }
    function open() {
      closeAll(wrapper);
      update();
      menu.hidden = false;
      wrapper.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      var roomBelow = window.innerHeight - trigger.getBoundingClientRect().bottom;
      if (roomBelow < Math.min(menu.scrollHeight || 180, 220) + 16) wrapper.classList.add('opens-up');
    }
    trigger.addEventListener('click', function () {
      if (menu.hidden) open(); else close();
    });
    trigger.addEventListener('keydown', function (event) {
      var buttons = Array.prototype.slice.call(menu.querySelectorAll('.ember-select-option:not(:disabled)'));
      var index = buttons.indexOf(document.activeElement);
      if (event.key === 'Escape') { close(); trigger.focus(); event.preventDefault(); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (menu.hidden) open();
        buttons = Array.prototype.slice.call(menu.querySelectorAll('.ember-select-option:not(:disabled)'));
        var next = event.key === 'ArrowDown' ? 0 : buttons.length - 1;
        if (index >= 0) next = (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        if (buttons[next]) buttons[next].focus();
      }
      else if (event.key === 'Enter' || event.key === ' ') {
        if (menu.hidden) { event.preventDefault(); open(); }
      }
    });
    menu.addEventListener('keydown', function (event) {
      var buttons = Array.prototype.slice.call(menu.querySelectorAll('.ember-select-option:not(:disabled)'));
      var index = buttons.indexOf(document.activeElement);
      if (event.key === 'Escape') { event.preventDefault(); close(); trigger.focus(); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        var next = (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        if (buttons[next]) buttons[next].focus();
      }
    });
    select.addEventListener('change', update);
    var optionObserver = new MutationObserver(update);
    optionObserver.observe(select, { childList: true, subtree: true, attributes: true });
    wrapper._zenoClose = close;
    wrapper._zenoUpdate = update;
    wrapper._zenoSource = select;
    update();
  }
  function closeAll(except) {
    document.querySelectorAll('.ember-select.is-open').forEach(function (wrapper) {
      if (wrapper !== except && wrapper._zenoClose) wrapper._zenoClose();
    });
  }
  function scanSelects(root) {
    var scope = root || document;
    scope.querySelectorAll('select.select').forEach(enhanceSelect);

    // Do not rebuild every menu during a general DOM scan. Rebuilding a menu
    // changes child nodes inside #app, which wakes this observer again and can
    // create an endless MutationObserver loop. Option/value changes are already
    // handled by each source select's own observers and change listener.
    scope.querySelectorAll('.ember-select').forEach(function (wrapper) {
      var source = wrapper._zenoSource;
      if (source) wrapper.hidden = !!source.closest('.hidden');
    });
  }
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.ember-select')) closeAll();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeAll();
  });
  scanSelects(document);
  var appRoot = document.getElementById('app');
  if (appRoot) {
    var appObserver = new MutationObserver(function (records) {
      var relevant = records.some(function (record) {
        return record.type === 'childList' || (record.type === 'attributes' && record.attributeName === 'class');
      });
      if (relevant) scanSelects(appRoot);
    });
    appObserver.observe(appRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  /* Month / Week / Day calendar modes reuse the existing calendar and task data. */
  /* Month / Week / Day planner controls with locale-safe date navigation. */
  function installPlannerModes() {
    var planner = document.getElementById('view-planner');
    var layout = planner && planner.querySelector('.calendar-layout');
    var grid = document.getElementById('calendarGrid');
    if (!planner || !layout || !grid || planner.querySelector('.ember-planner-toolbar')) return;

    var toolbar = document.createElement('div');
    toolbar.className = 'ember-planner-toolbar';
    toolbar.innerHTML =
      '<div class="ember-planner-switch" role="group" aria-label="Planner view">' +
        '<button class="ember-view-btn" type="button" data-planner-mode="month" aria-pressed="false">Month</button>' +
        '<button class="ember-view-btn" type="button" data-planner-mode="week" aria-pressed="false">Week</button>' +
        '<button class="ember-view-btn" type="button" data-planner-mode="day" aria-pressed="false">Day</button>' +
      '</div>' +
      '<div class="ember-planner-date-controls">' +
        '<button class="ember-date-btn" type="button" data-planner-shift="-1" aria-label="Previous period">←</button>' +
        '<button class="ember-date-btn today" type="button" data-planner-today>Today</button>' +
        '<button class="ember-date-btn" type="button" data-planner-shift="1" aria-label="Next period">→</button>' +
      '</div>';
    layout.insertAdjacentElement('beforebegin', toolbar);

    var mode = safeStorageGet('zeno.planner.mode', 'month');
    if (['month', 'week', 'day'].indexOf(mode) < 0) mode = 'month';

    function parseDateKeyV120(key) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ''))) return null;
      var parts = key.split('-').map(Number);
      var date = new Date(parts[0], parts[1] - 1, parts[2], 12);
      if (date.getFullYear() !== parts[0] || date.getMonth() !== parts[1] - 1 || date.getDate() !== parts[2]) return null;
      return date;
    }
    function dateKey(date) {
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    }
    function selectedCell() {
      return grid.querySelector('.cal-day.selected') || grid.querySelector('.cal-day.today');
    }
    function getDisplayedMonthV120() {
      var firstInMonth = grid.querySelector('.cal-day:not(.outside)[data-date]');
      var date = parseDateKeyV120(firstInMonth && firstInMonth.dataset.date);
      if (date) return date;
      var selected = selectedCell();
      return parseDateKeyV120(selected && selected.dataset.date);
    }
    function applyMode() {
      layout.classList.toggle('zeno-month-view', mode === 'month');
      layout.classList.toggle('zeno-week-view', mode === 'week');
      layout.classList.toggle('zeno-day-view', mode === 'day');
      toolbar.querySelectorAll('[data-planner-mode]').forEach(function (button) {
        var active = button.dataset.plannerMode === mode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      var cells = Array.prototype.slice.call(grid.querySelectorAll('.cal-day'));
      var selectedIndex = cells.findIndex(function (cell) { return cell.classList.contains('selected'); });
      var selectedWeek = selectedIndex < 0 ? -1 : Math.floor(selectedIndex / 7);
      cells.forEach(function (cell, index) {
        cell.classList.toggle('zeno-week-visible', mode === 'week' && Math.floor(index / 7) === selectedWeek);
      });
      safeStorageSet('zeno.planner.mode', mode);
    }
    function jumpToDateV120(key) {
      var target = parseDateKeyV120(key);
      if (!target) return false;
      var targetMonth = target.getFullYear() * 12 + target.getMonth();
      for (var attempt = 0; attempt < 2400; attempt += 1) {
        var displayed = getDisplayedMonthV120();
        if (!displayed) return false;
        var currentMonth = displayed.getFullYear() * 12 + displayed.getMonth();
        var delta = targetMonth - currentMonth;
        if (!delta) break;
        var monthButton = document.getElementById(delta > 0 ? 'nextMonth' : 'prevMonth');
        if (!monthButton) return false;
        monthButton.click();
      }
      var cell = grid.querySelector('.cal-day[data-date="' + key + '"]');
      if (!cell) return false;
      cell.click();
      applyMode();
      return true;
    }
    function shiftPeriod(direction) {
      var currentCell = selectedCell();
      var currentDate = parseDateKeyV120(currentCell && currentCell.dataset.date);
      if (!currentDate) return;
      var targetDate;
      if (mode === 'month') {
        targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + direction, 1, 12);
        var lastDay = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0, 12).getDate();
        targetDate.setDate(Math.min(currentDate.getDate(), lastDay));
      } else {
        targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + (mode === 'week' ? 7 : 1) * direction, 12);
      }
      jumpToDateV120(dateKey(targetDate));
    }

    toolbar.addEventListener('click', function (event) {
      var modeButton = event.target.closest('[data-planner-mode]');
      if (modeButton) {
        mode = modeButton.dataset.plannerMode;
        applyMode();
        return;
      }
      var shiftButton = event.target.closest('[data-planner-shift]');
      if (shiftButton) {
        shiftPeriod(Number(shiftButton.dataset.plannerShift));
        return;
      }
      if (event.target.closest('[data-planner-today]')) {
        var todayCell = grid.querySelector('.cal-day.today');
        if (todayCell) todayCell.click();
        else jumpToDateV120(dateKey(new Date()));
        applyMode();
      }
    });

    var gridObserver = new MutationObserver(applyMode);
    gridObserver.observe(grid, { childList: true, subtree: true });
    applyMode();
  }
  installPlannerModes();

  /* Insights: line chart dots are hidden until a point is inspected. */
  function installChartHover() {
    var shell = document.getElementById('insightChart');
    if (!shell) return;
    var tooltip = document.createElement('div');
    tooltip.className = 'zeno-chart-tooltip';
    tooltip.setAttribute('role', 'status');
    tooltip.setAttribute('aria-live', 'polite');
    shell.appendChild(tooltip);
    var activeCircle = null;
    var guide = null;
    var hideTimer = null;

    function hide() {
      if (activeCircle) activeCircle.classList.remove('ember-point-active');
      activeCircle = null;
      if (guide) guide.remove();
      guide = null;
      tooltip.classList.remove('visible');
    }
    function activate(circle, svg, clientX, clientY) {
      if (!circle || !svg) return;
      if (activeCircle) activeCircle.classList.remove('ember-point-active');
      activeCircle = circle;
      circle.classList.add('ember-point-active');
      var title = circle.querySelector('title');
      tooltip.textContent = title ? title.textContent : 'Chart data point';
      var shellRect = shell.getBoundingClientRect();
      var x = clientX - shellRect.left;
      var y = clientY - shellRect.top;
      if (!Number.isFinite(x) || x < 0 || x > shellRect.width) {
        var vb = svg.viewBox.baseVal;
        var rect = svg.getBoundingClientRect();
        x = rect.left - shellRect.left + (Number(circle.getAttribute('cx')) / vb.width) * rect.width;
        y = rect.top - shellRect.top + (Number(circle.getAttribute('cy')) / vb.height) * rect.height;
      }
      tooltip.style.left = Math.max(85, Math.min(shellRect.width - 85, x)) + 'px';
      tooltip.style.top = Math.max(34, y - 12) + 'px';
      tooltip.classList.add('visible');
      if (!guide || !guide.isConnected) {
        guide = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        guide.setAttribute('class', 'ember-chart-guide');
        svg.insertBefore(guide, svg.firstChild);
      }
      var cx = circle.getAttribute('cx');
      guide.setAttribute('x1', cx);
      guide.setAttribute('x2', cx);
      guide.setAttribute('y1', '18');
      guide.setAttribute('y2', '218');
      guide.setAttribute('aria-hidden', 'true');
    }
    function getPoint(event) {
      var svg = shell.querySelector('svg');
      if (!svg || !svg.querySelector('.chart-line')) return;
      var circles = Array.prototype.slice.call(svg.querySelectorAll('.chart-point'));
      if (!circles.length) return;
      var rect = svg.getBoundingClientRect();
      var vb = svg.viewBox && svg.viewBox.baseVal;
      if (!vb || !vb.width || !rect.width) return;
      var viewX = ((event.clientX - rect.left) / rect.width) * vb.width;
      var circle = circles.reduce(function (best, item) {
        return Math.abs(Number(item.getAttribute('cx')) - viewX) < Math.abs(Number(best.getAttribute('cx')) - viewX) ? item : best;
      }, circles[0]);
      activate(circle, svg, event.clientX, event.clientY);
    }
    shell.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch') return;
      window.clearTimeout(hideTimer);
      getPoint(event);
    });
    shell.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'touch') return;
      getPoint(event);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(hide, 2200);
    });
    shell.addEventListener('pointerleave', function (event) {
      if (event.pointerType === 'touch') return;
      hide();
    });
    shell.addEventListener('focusin', function (event) {
      var circle = event.target.closest && event.target.closest('.chart-point');
      if (!circle) return;
      var svg = circle.ownerSVGElement;
      activate(circle, svg, NaN, NaN);
    });
    shell.addEventListener('focusout', function (event) {
      if (event.target.closest && event.target.closest('.chart-point')) hide();
    });
    var chartObserver = new MutationObserver(function () {
      hide();
      var svg = shell.querySelector('svg');
      if (!svg) return;
      svg.querySelectorAll('.chart-point').forEach(function (circle) {
        var title = circle.querySelector('title');
        circle.setAttribute('tabindex', '0');
        circle.setAttribute('role', 'img');
        circle.setAttribute('aria-label', title ? title.textContent : 'Chart data point');
      });
    });
    chartObserver.observe(shell, { childList: true, subtree: true });
  }
  installChartHover();

  /* Keep the page shell stable and respect the reduced-motion preference. */
  document.documentElement.classList.add('zeno-ember');
})();
