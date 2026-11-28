(() => {
  const taskList = document.querySelector('[data-demo-tasks]');
  if (!taskList) return;
  taskList.addEventListener('click',event => {
    const button = event.target.closest('[data-demo-check]');
    if (!button) return;
    const row = button.closest('.ui-task');
    const isDone = row.classList.toggle('done');
    const icon = row.querySelector('.ui-check');
    if (icon) icon.textContent = isDone ? '✓' : '';
    row.setAttribute('aria-pressed',String(isDone));
    const rows = [...taskList.querySelectorAll('.ui-task')];
    const done = rows.filter(item=>item.classList.contains('done')).length;
    const labels = document.querySelectorAll('[data-demo-complete]');
    const progress = document.querySelector('[data-demo-progress]');
    labels.forEach(label => label.textContent = `${done} / ${rows.length}${label.closest('.ui-kpi') ? '' : ' complete'}`);
    if(progress) progress.style.width = `${Math.round(done/rows.length*100)}%`;
  });
  document.querySelectorAll('[data-chart-mode]').forEach(button => button.addEventListener('click',()=>{
    document.querySelectorAll('[data-chart-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    const mode = button.dataset.chartMode;
    const heights = mode === 'focus' ? [38,62,47,85,55,92,68] : mode === 'goals' ? [30,44,58,62,76,82,96] : [22,51,39,71,48,88,62];
    document.querySelectorAll('[data-chart-bars] i').forEach((bar,index)=>bar.style.height=`${heights[index]}%`);
    const metric = document.querySelector('[data-chart-metric]');
    if(metric) metric.textContent = mode === 'focus' ? 'Focus time' : mode === 'goals' ? 'Goal progress' : 'Tasks completed';
  }));
})();
