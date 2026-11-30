(()=>{'use strict';
if(window.ZENO_ALLOW_WORKSPACE!==true)return;
const DB_NAME='daymark-v5-local',DB_VERSION=1,STORE='state',STATE_ID='main',FALLBACK_KEY='daymark.data.v5',OLD_KEYS=['daymark.data.v4','daymark.data.v3','daymark.data.v2','daymark.data.v1'];
const dbStore=window.ZenoDB.create({dbName:DB_NAME,version:DB_VERSION,storeName:STORE,stateId:STATE_ID});
let commitQueue=Promise.resolve();
const cloneData=value=>dbStore.clone(value);
function deviceTimeZone(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{return 'UTC';}}
function appTimeZone(){const choice=(data&&data.settings&&data.settings.timeZone)||'auto';if(choice==='auto')return deviceTimeZone();try{new Intl.DateTimeFormat('en-US',{timeZone:choice}).format(new Date());return choice;}catch{return deviceTimeZone();}}
function dateKeyInZone(date,zone){try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}catch{return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}}
function hourInZone(date,zone){try{return Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).formatToParts(date).find(x=>x.type==='hour')?.value||date.getHours());}catch{return date.getHours();}}
const $=id=>document.getElementById(id),today=()=>dateKeyInZone(new Date(),appTimeZone()),dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parseDate=k=>{const [y,m,d]=String(k||'').split('-').map(Number);return new Date(y||2000,(m||1)-1,d||1,12)};
const shiftDate=(k,n)=>{const d=parseDate(k);d.setDate(d.getDate()+n);return dateKey(d)};
const uid=()=>window.crypto&&crypto.randomUUID?crypto.randomUUID():`dm_${Date.now()}_${Math.random().toString(36).slice(2,11)}`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const appLocale=()=>{const value=data?.settings?.locale||'auto';if(value==='auto')return navigator.language||'en-US';try{new Intl.DateTimeFormat(value).format(new Date());return value;}catch{return navigator.language||'en-US';}};
const dateLabel=(k,opts={weekday:'short',month:'short',day:'numeric'})=>parseDate(k).toLocaleDateString(appLocale(),opts);
const defaultData=()=>({version:8,projects:[],goals:[],tasks:[],occurrences:[],focusSessions:[],notes:[],activity:[],tombstones:[],settings:{timeZone:'auto',locale:'auto',weekStart:'auto'}});
let data=defaultData(),db=null,dbMode='checking',currentView='home',selectedDate=today(),viewMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedProjectId='',timer={duration:1500,left:1500,running:false,interval:null},toastTimer=null,confirmAction=null,chartMode='line';
let insightMetric='tasks',insightRange=30,draggedOccurrenceId='',draggedGoalTaskId='',undoSnapshot=null,undoTimer=null,undoTimerState=null;
let renderBezierLineChart;timer.elapsedSeconds=0;timer.startedAt=null;timer.startDate=today();timer.taskId='';timer.sessionId='';
function validDate(k){return typeof k==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k)&&dateKey(parseDate(k))===k}
function cleanState(raw){const d=defaultData();if(!raw||typeof raw!=='object')return d;
 d.projects=Array.isArray(raw.projects)?raw.projects.filter(x=>x&&x.id&&x.title).map(x=>({...x,id:String(x.id),title:String(x.title).slice(0,100),description:String(x.description||'').slice(0,500),status:['active','planned','on-hold','completed'].includes(x.status)?x.status:'active',deadline:validDate(x.deadline)?x.deadline:'',createdAt:x.createdAt||new Date().toISOString(),updatedAt:x.updatedAt||new Date().toISOString()})):[];
 d.goals=Array.isArray(raw.goals)?raw.goals.filter(x=>x&&x.id&&x.title).map(x=>({...x,id:String(x.id),projectId:String(x.projectId||''),title:String(x.title).slice(0,120),description:String(x.description||'').slice(0,500),startDate:validDate(x.startDate)?x.startDate:today(),deadline:validDate(x.deadline)?x.deadline:today(),weight:clamp(+x.weight||1,1,10),status:['active','paused'].includes(x.status)?x.status:'active',createdAt:x.createdAt||new Date().toISOString(),updatedAt:x.updatedAt||new Date().toISOString()})):[];
 d.tasks=Array.isArray(raw.tasks)?raw.tasks.filter(x=>x&&x.id&&x.title).map(x=>({...x,id:String(x.id),title:String(x.title).slice(0,120),scope:x.scope==='personal'||(!x.goalId&&x.scope!=='goal')?'personal':'goal',goalId:String(x.goalId||''),startDate:validDate(x.startDate)?x.startDate:validDate(x.date)?x.date:today(),repeat:['daily','weekly'].includes(x.repeat)?x.repeat:'once',weekdays:Array.isArray(x.weekdays)?[...new Set(x.weekdays.map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort((a,b)=>a-b):[1,2,3,4,5],durationDays:clamp(+x.durationDays||1,1,730),priority:['high','medium','low'].includes(x.priority)?x.priority:'medium',estimate:clamp(+x.estimate||0,0,1440),notes:String(x.notes||'').slice(0,500),createdAt:x.createdAt||new Date().toISOString(),updatedAt:x.updatedAt||new Date().toISOString()})):[];
 d.occurrences=Array.isArray(raw.occurrences)?raw.occurrences.filter(x=>x&&x.id&&x.taskId&&validDate(x.date)).map(x=>({...x,id:String(x.id),taskId:String(x.taskId),date:x.date,done:!!x.done,completedAt:x.completedAt||null,updatedAt:x.updatedAt||new Date().toISOString()})):[];
 d.focusSessions=Array.isArray(raw.focusSessions)?raw.focusSessions.filter(x=>x&&validDate(x.date)).map(x=>({...x,id:String(x.id||uid()),date:x.date,minutes:clamp(+x.minutes||0,0,720),taskId:String(x.taskId||''),mode:String(x.mode||'Focus'),updatedAt:x.updatedAt||new Date().toISOString()})):[];
 d.notes=Array.isArray(raw.notes)?raw.notes.filter(x=>x&&x.id).map(x=>({...x,id:String(x.id),title:String(x.title||'Untitled note').slice(0,120),body:String(x.body||'').slice(0,20000),projectId:String(x.projectId||''),goalId:String(x.goalId||''),pinned:!!x.pinned,tags:Array.isArray(x.tags)?x.tags.map(String).slice(0,20):[],createdAt:x.createdAt||new Date().toISOString(),updatedAt:x.updatedAt||new Date().toISOString()})):[];
 d.activity=Array.isArray(raw.activity)?raw.activity.filter(x=>x&&x.id&&x.createdAt).map(x=>({...x,id:String(x.id),type:String(x.type||'workspace'),title:String(x.title||'Activity').slice(0,180),detail:String(x.detail||'').slice(0,500),createdAt:String(x.createdAt),entityId:String(x.entityId||'')})).slice(-500):[];
 d.tombstones=Array.isArray(raw.tombstones)?raw.tombstones.filter(x=>x&&x.id&&x.type&&x.deletedAt).map(x=>({...x,id:String(x.id),type:String(x.type),deletedAt:String(x.deletedAt)})):[];
 const prefs=raw.settings&&typeof raw.settings==='object'?raw.settings:{};d.settings={...prefs,timeZone:typeof prefs.timeZone==='string'?prefs.timeZone:'auto',locale:typeof prefs.locale==='string'?prefs.locale:'auto',weekStart:['auto',0,1,6,'0','1','6'].includes(prefs.weekStart)?String(prefs.weekStart):'auto',dailyFocusTargetMinutes:clamp(+prefs.dailyFocusTargetMinutes||180,15,720)};
 // Repair old or partially-imported references: no orphan goals or tasks.
 const projectIds=new Set(d.projects.map(x=>x.id));
 d.goals=d.goals.filter(g=>projectIds.has(g.projectId));const goalIds=new Set(d.goals.map(x=>x.id));
 d.tasks=d.tasks.filter(t=>t.scope==='personal'||goalIds.has(t.goalId));const taskIds=new Set(d.tasks.map(x=>x.id));
 d.occurrences=d.occurrences.filter(o=>taskIds.has(o.taskId));return d;
}
function addOccurrences(task){const arr=[],days=Array.isArray(task.weekdays)&&task.weekdays.length?task.weekdays:[1,2,3,4,5,6,0];for(let i=0;i<task.durationDays;i++){const date=shiftDate(task.startDate,i);if(task.repeat==='weekly'&&!days.includes(parseDate(date).getDay()))continue;arr.push({id:uid(),taskId:task.id,date,done:false,completedAt:null,sortOrder:0,updatedAt:new Date().toISOString()});}return arr;}
function migrateOld(raw){const d=defaultData();if(!raw||typeof raw!=='object')return d;const now=new Date().toISOString();const oldProjects=Array.isArray(raw.projects)?raw.projects:[],oldGoals=Array.isArray(raw.goals)?raw.goals:[],oldTasks=Array.isArray(raw.tasks)?raw.tasks:[],oldRoutines=Array.isArray(raw.routines)?raw.routines:[];
 const projectMap=new Map();oldProjects.forEach(p=>{const id=String(p.id||uid());projectMap.set(String(p.id),id);d.projects.push({id,title:String(p.title||'Imported project'),description:String(p.description||''),status:['active','planned','on-hold','completed'].includes(p.status)?p.status:'active',deadline:validDate(p.deadline)?p.deadline:'',createdAt:p.createdAt||now,updatedAt:now});});
 let fallbackProject=null;function ensureProject(title='Personal workspace'){if(!fallbackProject){fallbackProject={id:uid(),title,description:'Created while importing your V4.1 data.',status:'active',deadline:'',createdAt:now,updatedAt:now};d.projects.push(fallbackProject);}return fallbackProject;}
 const goalMap=new Map();oldGoals.forEach(g=>{let linked=oldProjects.find(p=>p.goalId===g.id);let projectId=linked?projectMap.get(String(linked.id)):'';if(!projectId)projectId=ensureProject(oldProjects.length?'Imported goals':'Personal workspace').id;const id=String(g.id||uid());goalMap.set(String(g.id),id);d.goals.push({id,projectId,title:String(g.title||'Imported goal'),description:String(g.description||''),startDate:validDate(g.startDate)?g.startDate:today(),deadline:validDate(g.deadline)?g.deadline:validDate(g.startDate)?g.startDate:shiftDate(today(),30),weight:1,status:g.status==='paused'?'paused':'active',createdAt:g.createdAt||now,updatedAt:now});});
 const generalGoals=new Map();function ensureGoal(projectId,title='Imported tasks'){let goal=generalGoals.get(projectId);if(!goal){goal={id:uid(),projectId,title,description:'Tasks imported from your previous Zeno version.',startDate:today(),deadline:shiftDate(today(),30),weight:1,status:'active',createdAt:now,updatedAt:now};d.goals.push(goal);generalGoals.set(projectId,goal);}return goal;}
 oldTasks.forEach(t=>{let g=d.goals.find(x=>x.id===goalMap.get(String(t.goalId||'')));if(!g){let pId=projectMap.get(String(t.projectId||''));if(!pId)pId=ensureProject().id;g=ensureGoal(pId,pId===fallbackProject?.id?'Inbox':'Imported tasks');}const task={id:String(t.id||uid()),title:String(t.title||'Imported task'),goalId:g.id,startDate:validDate(t.date)?t.date:today(),repeat:'once',durationDays:1,priority:['high','medium','low'].includes(t.priority)?t.priority:'medium',estimate:+t.estimate||0,notes:String(t.notes||''),createdAt:t.createdAt||now,updatedAt:now};d.tasks.push(task);const occ={id:uid(),taskId:task.id,date:task.startDate,done:!!t.done,completedAt:t.done?now:null,updatedAt:now};d.occurrences.push(occ);});
 oldRoutines.forEach(r=>{let g=d.goals.find(x=>x.id===goalMap.get(String(r.goalId||'')));if(!g){let pId=projectMap.get(String(r.projectId||''));if(!pId)pId=ensureProject().id;g=ensureGoal(pId,'Daily practices');}const start=validDate(r.startDate)?r.startDate:today(),duration=r.endDate&&validDate(r.endDate)?clamp(Math.floor((parseDate(r.endDate)-parseDate(start))/86400000)+1,1,730):365;const task={id:String(r.id||uid()),title:String(r.title||'Imported routine'),goalId:g.id,startDate:start,repeat:'daily',durationDays:duration,priority:['high','medium','low'].includes(r.priority)?r.priority:'medium',estimate:+r.estimate||0,notes:'Imported recurring routine from V4.1.',createdAt:now,updatedAt:now};d.tasks.push(task);const checks=Array.isArray(raw.routineChecks?.[r.id])?raw.routineChecks[r.id]:[];for(let i=0;i<duration;i++){const date=shiftDate(start,i),done=checks.includes(date);d.occurrences.push({id:uid(),taskId:task.id,date,done,completedAt:done?now:null,updatedAt:now});}});
 d.focusSessions=Array.isArray(raw.focusSessions)?raw.focusSessions.map(s=>({id:String(s.id||uid()),date:validDate(s.date)?s.date:today(),minutes:clamp(+s.minutes||0,0,300),taskId:String(s.taskId||''),mode:String(s.mode||'Focus'),updatedAt:now})):[];
 return cleanState(d);
}
function openDB(){return dbStore.open();}
function readSnapshot(){return dbStore.readSnapshot(db);}
function writeSnapshot(value){return dbStore.writeSnapshot(db,value);}
function fallbackWrite(value){return dbStore.writeFallback(FALLBACK_KEY,value);}
async function initialise(){try{db=await openDB();dbMode='indexeddb';let stored=await readSnapshot();if(stored){data=cleanState(stored);}else{let imported=null;for(const key of OLD_KEYS){try{const raw=localStorage.getItem(key);if(raw){imported=migrateOld(JSON.parse(raw));break;}}catch(e){console.warn('Could not migrate',key,e);}}if(!imported){try{const fallback=dbStore.readFallback(FALLBACK_KEY);if(fallback)imported=cleanState(fallback);}catch{}}data=imported||defaultData();await writeSnapshot(data);if(imported){$('migrationBanner').classList.add('show');$('migrationBanner').textContent='Your previous workspace data has been imported into Zeno. Your original backup remains unchanged; export a fresh Zeno backup for safekeeping.';}}}catch(e){console.warn('IndexedDB unavailable; using local fallback',e);dbMode='localstorage';try{const raw=dbStore.readFallback(FALLBACK_KEY);data=raw?cleanState(raw):defaultData();}catch{data=defaultData();}$('storageBanner').classList.add('show');$('storageBanner').textContent='Zeno is having trouble saving your latest changes. Please refresh the app and export a backup if needed.';}updateStorageStatus();render();}
async function persist(snapshot=data){try{const stableSnapshot=cloneData(snapshot);if(dbMode==='indexeddb'&&db){await writeSnapshot(stableSnapshot);return true;}if(dbMode==='localstorage')return fallbackWrite(stableSnapshot);return false;}catch(e){console.error('Persistence failed',e);toast('Save failed. Your previous stored data is unchanged. Export a backup if possible.');return false;}}
function stampDiff(before,after){const types=['projects','goals','tasks','occurrences','focusSessions'];const now=new Date().toISOString();for(const type of types){const oldMap=new Map((before[type]||[]).map(x=>[x.id,x]));const newMap=new Map((after[type]||[]).map(x=>[x.id,x]));for(const [id,obj] of newMap){const old=oldMap.get(id);const a=JSON.stringify({...obj,updatedAt:undefined}),b=old?JSON.stringify({...old,updatedAt:undefined}):null;if(!old||a!==b)obj.updatedAt=now;}for(const [id,obj] of oldMap){if(!newMap.has(id)&&!after.tombstones.some(t=>t.id===id&&t.type===type)){after.tombstones.push({id,type,deletedAt:now});}}}}
async function commit(mutator,message='',afterRender=render){
 const execute=async()=>{
  const before=cloneData(data);
  try{await mutator();if(message&&Array.isArray(data.activity)){const lower=String(message).toLowerCase();const type=/note/.test(lower)?'notes':/focus/.test(lower)?'focus':/project|goal/.test(lower)?'projects':/task|occurrence/.test(lower)?'tasks':'workspace';data.activity.push({id:uid(),type,title:String(message).slice(0,180),detail:'',createdAt:new Date().toISOString(),entityId:''});if(data.activity.length>500)data.activity=data.activity.slice(-500);}stampDiff(before,data);data=cleanState(data);}
  catch(e){console.error('Zeno mutation failed',e);data=before;render();toast('That change could not be applied.');return false;}
  const committedSnapshot=cloneData(data);
  if(!await persist(committedSnapshot)){data=before;render();return false;}
  // Render only after the IndexedDB transaction has completed successfully.
  if(afterRender){try{afterRender();}catch(e){console.error('Post-save render failed',e);toast('Saved successfully, but this view needs refreshing.');}}
  if(message)toast(message);
  return true;
 };
 const pending=commitQueue.then(execute,execute);
 commitQueue=pending.then(()=>undefined,()=>undefined);
 return pending;
}
function updateStorageStatus(){return;}
function toast(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2600);}
function openModal(id){$(id).classList.add('show');const f=$(id).querySelector('input:not([type=hidden]),select,textarea');if(f)setTimeout(()=>f.focus(),40)}function closeModal(id){$(id).classList.remove('show')}
function askConfirm(message,action){confirmAction=action;$('confirmCopy').textContent=message;openModal('confirmModal')}function runConfirm(){const fn=confirmAction;confirmAction=null;closeModal('confirmModal');if(fn)fn();}
function projectById(id){return data.projects.find(x=>x.id===id)}function goalById(id){return data.goals.find(x=>x.id===id)}function taskById(id){return data.tasks.find(x=>x.id===id)}function occById(id){return data.occurrences.find(x=>x.id===id)}
function tasksForGoal(goalId){return data.tasks.filter(t=>t.goalId===goalId)}function goalsForProject(projectId){return data.goals.filter(g=>g.projectId===projectId)}function occurrencesForTask(taskId){return data.occurrences.filter(o=>o.taskId===taskId)}function isOccurrenceDone(occ){return !!occ.done}
// Completion flags are filtered in-memory after the single IndexedDB snapshot is read; they are never IndexedDB indexes.
function goalProgress(goal){const tasks=tasksForGoal(goal.id),ids=new Set(tasks.map(t=>t.id)),occ=data.occurrences.filter(o=>ids.has(o.taskId));if(!occ.length)return 0;return Math.round(occ.filter(o=>o.done).length/occ.length*100)}
function goalCounts(goal){const tasks=tasksForGoal(goal.id),ids=new Set(tasks.map(t=>t.id)),occ=data.occurrences.filter(o=>ids.has(o.taskId));return{done:occ.filter(o=>o.done).length,total:occ.length}}
function projectProgress(project){const goals=goalsForProject(project.id);if(!goals.length)return 0;const totalWeight=goals.reduce((n,g)=>n+(+g.weight||1),0);return Math.round(goals.reduce((n,g)=>n+goalProgress(g)*(+g.weight||1),0)/totalWeight)}
function occurrencesOn(date){return data.occurrences.filter(o=>o.date===date).map(o=>({occ:o,task:taskById(o.taskId),goal:goalById(taskById(o.taskId)?.goalId)})).filter(x=>x.task&&x.goal).sort((a,b)=>({high:0,medium:1,low:2}[a.task.priority]-({high:0,medium:1,low:2}[b.task.priority])||a.task.title.localeCompare(b.task.title)))}
function dayStats(date){const list=occurrencesOn(date);return{total:list.length,done:list.filter(x=>x.occ.done).length,pct:list.length?Math.round(list.filter(x=>x.occ.done).length/list.length*100):0,list}}
function weekFocus(){return data.focusSessions.filter(s=>s.date>=shiftDate(today(),-6)&&s.date<=today()).reduce((n,s)=>n+s.minutes,0)}
function streakStats(){const active=new Set(data.occurrences.filter(o=>o.done).map(o=>o.date));let current=0,start=active.has(today())?today():active.has(shiftDate(today(),-1))?shiftDate(today(),-1):'';if(start){let d=start;while(active.has(d)){current++;d=shiftDate(d,-1);}}let best=0,run=0,dates=[...active].sort();let prev='';for(const date of dates){if(prev&&shiftDate(prev,1)===date)run++;else run=1;best=Math.max(best,run);prev=date;}return{current,best};}
function empty(title,copy){return `<div class="empty"><strong>${esc(title)}</strong>${esc(copy)}</div>`}
function taskMarkup(x){const {occ,task,goal}=x;return `<div class="task-row ${occ.done?'done':''}"><button class="task-check ${occ.done?'checked':''}" data-action="toggle-occ" aria-pressed="${occ.done?'true':'false'}" data-id="${esc(occ.id)}" aria-label="${occ.done?'Mark incomplete':'Mark complete'}"><svg class="task-check-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3.2 8.2 3 3.1 6.8-7"/></svg></button><div class="task-main"><div class="task-name">${esc(task.title)}</div><div class="task-meta"><span>${esc(goal?.title||'Goal')}</span><span>·</span><span>${esc(task.repeat==='weekly'?'WEEKLY':task.repeat==='daily'?'DAILY':'ONCE')}</span>${task.estimate?`<span>· ${task.estimate} MIN</span>`:''}</div></div><div class="task-tools"><button class="tool-btn" data-action="edit-task" data-id="${esc(task.id)}" title="Edit task">✎</button><button class="tool-btn delete" data-action="delete-task" data-id="${esc(task.id)}" title="Delete task">×</button></div></div>`}
function projectMarkup(p){const goals=goalsForProject(p.id),pct=projectProgress(p);return `<article class="card project-card ${selectedProjectId===p.id?'selected':''}" data-action="select-project" data-id="${esc(p.id)}"><div class="project-top"><div><h3 class="project-name">${esc(p.title)}</h3><p class="project-desc">${esc(p.description||'A project in progress.')}</p></div><span class="tag">${esc(p.status.toUpperCase())}</span></div><div class="progress-row"><span>${goals.length} GOALS</span><strong>${pct}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><div class="project-meta"><span>${p.deadline?'TARGET '+esc(dateLabel(p.deadline,{month:'short',day:'numeric',year:'numeric'})):'NO TARGET DATE'}</span><span>${goals.reduce((n,g)=>n+goalCounts(g).done,0)} TASK OCCURRENCES DONE</span></div></article>`}
function goalMarkup(g){const count=goalCounts(g),pct=goalProgress(g);return `<article class="goal-card"><div class="project-top"><div><h3>${esc(g.title)}</h3><p>${esc(g.description||'A meaningful step within this project.')}</p></div><div class="goal-actions"><button class="tool-btn" data-action="edit-goal" data-id="${esc(g.id)}" title="Edit goal">✎</button><button class="tool-btn delete" data-action="delete-goal" data-id="${esc(g.id)}" title="Delete goal">×</button></div></div><div class="progress-row"><span>${count.done} / ${count.total} DAILY ACTIONS</span><strong>${pct}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><div class="project-meta"><span>${esc(dateLabel(g.startDate,{month:'short',day:'numeric'}))} — ${esc(dateLabel(g.deadline,{month:'short',day:'numeric',year:'numeric'}))}</span><span>WEIGHT ${g.weight}</span></div><div class="goal-tasks"><div class="goal-tasks-head"><b>Tasks under this goal</b><button class="btn small" data-action="add-goal-task" data-id="${esc(g.id)}">＋ Add task</button></div><div class="task-list">${tasksForGoal(g.id).length?tasksForGoal(g.id).map(t=>{const occ=occurrencesForTask(t.id).sort((a,b)=>a.date.localeCompare(b.date));const completed=occ.filter(o=>o.done).length;return `<div class="task-row"><div class="task-main"><div class="task-name">${esc(t.title)}</div><div class="task-meta"><span>${esc(t.repeat==='daily'?`DAILY · ${t.durationDays} DAYS`:`ONE-TIME · ${dateLabel(t.startDate)}`)}</span><span>· ${completed}/${occ.length} COMPLETE</span></div></div><div class="task-tools"><button class="tool-btn" data-action="edit-task" data-id="${esc(t.id)}">✎</button><button class="tool-btn delete" data-action="delete-task" data-id="${esc(t.id)}">×</button></div></div>`}).join(''):empty('No tasks yet','Add the actions that will complete this goal.')}</div></div></article>`}
function renderHome(){const now=new Date(),hour=now.getHours(),greeting=hour<12?'Good morning.':hour<17?'Good afternoon.':'Good evening.';$('greeting').textContent=greeting;$('greetingSub').textContent='Quiet focus. Meaningful progress.';const st=streakStats();$('streakNow').textContent=st.current;$('streakBest').textContent=st.best;const s=dayStats(today());$('todayCount').textContent=`${s.total} TASK${s.total===1?'':'S'}`;$('homeTasks').innerHTML=s.list.length?s.list.map(taskMarkup).join(''):empty('A clear page.','Add a personal task for today, or create a goal task inside Projects.');$('todaySummary').textContent=`${s.done} / ${s.total} completed`;$('todayPct').textContent=`${s.pct}%`;$('todayProgress').style.width=`${s.pct}%`;$('weekFocus').textContent=weekFocus()>=60?`${(weekFocus()/60).toFixed(1)}h`:`${weekFocus()}m`;$('activeProjects').textContent=data.projects.filter(p=>p.status==='active').length;const active=data.projects.filter(p=>p.status==='active').slice(0,3);$('homeProjects').innerHTML=active.length?active.map(p=>`<div style="margin-bottom:13px"><div class="progress-row"><strong>${esc(p.title)}</strong><span>${projectProgress(p)}%</span></div><div class="progress-track"><div class="progress-fill" style="width:${projectProgress(p)}%"></div></div><div class="small-text" style="margin-top:5px">${goalsForProject(p.id).length} goals</div></div>`).join(''):'<div class="empty"><strong>No project yet.</strong>Create a project, define its goals and begin.</div>';}
function renderProjects(){const list=$('projectList');list.innerHTML=data.projects.length?data.projects.map(projectMarkup).join(''):empty('Nothing begins until you begin.','Create a project, then break it into goals.');const p=projectById(selectedProjectId);const detail=$('projectDetail');if(!p){detail.classList.add('hidden');detail.innerHTML='';return;}detail.classList.remove('hidden');const goals=goalsForProject(p.id);detail.innerHTML=`<div class="detail-header"><div><div class="eyebrow">PROJECT WORKSPACE</div><h2 class="page-title" style="font-size:32px">${esc(p.title)}</h2><p class="page-sub">${esc(p.description||'The goals below define what makes this project complete.')}</p><div class="project-meta"><span>${goals.length} GOALS</span><span>${projectProgress(p)}% PROJECT PROGRESS</span>${p.deadline?`<span>TARGET ${esc(dateLabel(p.deadline,{month:'short',day:'numeric',year:'numeric'}))}</span>`:''}</div></div><div class="page-actions"><button class="btn" data-action="edit-project" data-id="${esc(p.id)}">Edit project</button><button class="btn danger" data-action="delete-project" data-id="${esc(p.id)}">Delete</button><button class="btn primary" data-action="add-project-goal" data-id="${esc(p.id)}">＋ Add goal</button></div></div><div class="progress-row"><strong>Overall project progress</strong><strong>${projectProgress(p)}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${projectProgress(p)}%"></div></div><div class="goal-list">${goals.length?goals.map(goalMarkup).join(''):empty('This project needs its first goal.','Goals are the building blocks of a project. Add one to begin.')}</div>`;}
function renderPlanner(){const y=viewMonth.getFullYear(),m=viewMonth.getMonth();$('monthLabel').textContent=viewMonth.toLocaleDateString(appLocale(),{month:'long',year:'numeric'});const grid=$('calendarGrid');grid.innerHTML='';calendarWeekLabels().forEach(w=>grid.appendChild(Object.assign(document.createElement('div'),{className:'weekday',textContent:w})));const first=new Date(y,m,1,12),offset=(first.getDay()-calendarWeekStart()+7)%7,days=new Date(y,m+1,0).getDate(),rows=Math.ceil((offset+days)/7);for(let i=0;i<rows*7;i++){const n=i-offset+1,d=new Date(y,m,n,12),k=dateKey(d),inMonth=n>=1&&n<=days,s=dayStats(k),b=document.createElement('button');b.type='button';b.className=`cal-day${inMonth?'':' outside'}${k===today()?' today':''}${k===selectedDate?' selected':''}`;b.dataset.date=k;b.textContent=String(d.getDate());if(s.total){const dots=document.createElement('span');dots.className='dots';for(let j=0;j<Math.min(s.total,4);j++){const dot=document.createElement('i');if(j<s.done)dot.className='done';dots.appendChild(dot);}b.appendChild(dots);}b.title=`${dateLabel(k,{month:'long',day:'numeric'})} · ${s.done}/${s.total}`;b.addEventListener('click',()=>{selectedDate=k;renderPlanner();});grid.appendChild(b);}const s=dayStats(selectedDate);$('selectedDateTitle').textContent=selectedDate===today()?"Today's tasks":dateLabel(selectedDate,{weekday:'long',month:'long',day:'numeric'});$('selectedDateCaption').textContent=`${s.done} of ${s.total} scheduled tasks complete.`;$('selectedTaskCount').textContent=`${s.total} TASK${s.total===1?'':'S'}`;$('selectedTasks').innerHTML=s.list.length?s.list.map(taskMarkup).join(''):empty('No task scheduled.','Add one here and it will also appear on the home screen.');}
function renderFocus(){const old=$('focusTask').value;$('focusTask').innerHTML='<option value="">General focus session</option>'+data.tasks.map(t=>`<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('');if(taskById(old))$('focusTask').value=old;const todayMin=data.focusSessions.filter(s=>s.date===today()).reduce((n,s)=>n+s.minutes,0),week=data.focusSessions.filter(s=>s.date>=shiftDate(today(),-6)&&s.date<=today()).reduce((n,s)=>n+s.minutes,0),all=data.focusSessions.reduce((n,s)=>n+s.minutes,0);$('focusToday').textContent=`${todayMin}m`;$('focusWeek').textContent=`${week}m`;$('focusTotal').textContent=data.focusSessions.length;$('focusAll').textContent=`${(all/60).toFixed(1)}h`;updateTimerDisplay();}
function chartData(metric=insightMetric,range=insightRange){const arr=[];for(let i=range-1;i>=0;i--){const date=shiftDate(today(),-i),s=dayStats(date),focus=totalFocusSeconds(date);arr.push({date,pct:s.pct,done:s.done,total:s.total,focusSeconds:focus,value:metric==='focus'?focus/60:s.done});}return arr;}
function renderLineChart(arr,metric=insightMetric){return renderBezierLineChart(arr,metric);}
function renderHistogram(arr){const w=900,h=250,pad={l:44,r:20,t:15,b:35},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b,step=cw/arr.length,bw=step*.55;let out='';for(let v=0;v<=100;v+=25){const y=pad.t+ch-(v/100)*ch;out+=`<line class="chart-gridline" x1="${pad.l}" y1="${y}" x2="${w-pad.r}" y2="${y}"/><text class="chart-axis" x="${pad.l-10}" y="${y+4}" text-anchor="end">${v}</text>`;}arr.forEach((a,i)=>{const x=pad.l+i*step+(step-bw)/2,bh=ch*a.pct/100,y=pad.t+ch-bh;out+=`<rect class="chart-bar-bg" x="${x}" y="${pad.t}" width="${bw}" height="${ch}" rx="5"/><rect class="chart-bar" x="${x}" y="${y}" width="${bw}" height="${bh}" rx="5"><title>${a.date}: ${a.done}/${a.total}</title></rect><text class="chart-axis" x="${x+bw/2}" y="${h-8}" text-anchor="middle">${dateLabel(a.date,{day:'numeric'})}</text>`;});return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily task completion histogram">${out}</svg>`;}
function renderPie(arr){const total=arr.reduce((n,a)=>n+a.total,0),done=arr.reduce((n,a)=>n+a.done,0),pct=total?Math.round(done/total*100):0;return `<div class="pie-wrap"><div class="pie-ring" style="--done-angle:${pct*3.6}deg"><div class="pie-center"><strong>${pct}%</strong><span>COMPLETE</span></div></div><div class="legend-list"><div><i class="legend-dot"></i>Completed <b>${done}</b></div><div><i class="legend-dot pending"></i>Remaining <b>${Math.max(0,total-done)}</b></div><div class="small-text">${total} scheduled task occurrences across 14 days</div></div></div>`;}
function renderInsights(){const arr=chartData(),total=arr.reduce((n,a)=>n+a.total,0),done=arr.reduce((n,a)=>n+a.done,0),focus=data.focusSessions.filter(s=>s.date>=shiftDate(today(),-29)&&s.date<=today()).reduce((n,s)=>n+s.minutes,0);$('insightRate').textContent=`${total?Math.round(done/total*100):0}%`;$('insightDone').textContent=String(done);$('insightFocus').textContent=focus>=60?`${(focus/60).toFixed(1)}h`:`${focus}m`;$('insightGoals').textContent=data.goals.filter(g=>goalProgress(g)===100).length;const box=$('insightChart');box.innerHTML=chartMode==='line'?renderLineChart(arr):chartMode==='histogram'?renderHistogram(arr):renderPie(arr);const body=$('insightTable');body.innerHTML='';arr.slice().reverse().forEach(a=>{const mins=data.focusSessions.filter(s=>s.date===a.date).reduce((n,s)=>n+s.minutes,0),tr=document.createElement('tr');[dateLabel(a.date,{weekday:'short',month:'short',day:'numeric'}),String(a.done),String(a.total),`${mins}m`,a.total?`${a.pct}%`:'—'].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.appendChild(td);});body.appendChild(tr);});}
function render(){const map={home:renderHome,projects:renderProjects,planner:renderPlanner,focus:renderFocus,insights:renderInsights,notes:renderNotes,journey:renderJourney,activity:renderActivity,review:renderWeeklyReview};(map[currentView]||renderHome)();$('topDate').textContent=dateLabel(today(),{weekday:'short',month:'short',day:'numeric',year:'numeric'});}
function applyWallpaper(){const layer=$('wallpaperLayer');if(layer)layer.remove();}
function setView(view){currentView=view;document.body.dataset.view=view;document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${view}`));document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.view===view));const labels={home:'Home',projects:'Projects',planner:'Planner',focus:'Focus',insights:'Insights',notes:'Notes',journey:'Journey',activity:'Activity',review:'Weekly review'};$('crumb').textContent=labels[view]||'Home';applyWallpaper(view);render();}
function openProjectEditor(project){$('projectId').value=project?.id||'';$('projectTitle').value=project?.title||'';$('projectDescription').value=project?.description||'';$('projectDeadline').value=project?.deadline||'';$('projectStatus').value=project?.status||'active';$('projectModalTitle').textContent=project?'Edit project':'Create a project';openModal('projectModal');}
function openGoalEditor(projectId,goal){if(!projectId&&goal)projectId=goal.projectId;if(!projectId){toast('Open a project before creating a goal.');return;}$('goalId').value=goal?.id||'';$('goalProjectId').value=projectId;$('goalTitle').value=goal?.title||'';$('goalDescription').value=goal?.description||'';$('goalStart').value=goal?.startDate||today();$('goalDeadline').value=goal?.deadline||shiftDate(today(),30);$('goalWeight').value=goal?.weight||1;$('goalStatus').value=goal?.status||'active';$('goalModalTitle').textContent=goal?'Edit goal':'Add a goal';openModal('goalModal');}
function openTaskEditor(date=today(),goalId='',task=null){if(task)goalId=task.goalId;if(!goalId&&!task){const activeGoals=data.goals.filter(g=>g.status==='active');if(!activeGoals.length){toast('Create a project and goal before adding tasks.');setView('projects');return;}goalId=activeGoals[0].id;}$('taskId').value=task?.id||'';$('taskGoalId').innerHTML='<option value="">Select a goal</option>'+data.goals.map(g=>`<option value="${esc(g.id)}">${esc(projectById(g.projectId)?.title||'Project')} — ${esc(g.title)}</option>`).join('');$('taskGoalId').value=goalId||'';$('taskTitle').value=task?.title||'';$('taskStart').value=task?.startDate||date;$('taskPriority').value=task?.priority||'medium';$('taskEstimate').value=task?.estimate??30;$('taskRepeat').value=task?.repeat||'once';$('taskDuration').value=task?.durationDays||30;$('taskDeadline').value=task?.repeat==='daily'?shiftDate(task.startDate,task.durationDays-1):'';$('taskNotes').value=task?.notes||'';$('taskModalTitle').textContent=task?'Edit task':'Add a task';$('taskRepeat').disabled=!!task;$('taskDuration').disabled=!!task;$('taskDeadline').disabled=!!task;$('taskDurationWrap').style.display=!task&&$('taskRepeat').value==='daily'?'block':'none';$('taskDeadlineWrap').style.display=!task&&$('taskRepeat').value==='daily'?'block':'none';openModal('taskModal');}
function updateRepeatFields(source='repeat'){const daily=$('taskRepeat').value==='daily';$('taskDurationWrap').style.display=daily?'block':'none';$('taskDeadlineWrap').style.display=daily?'block':'none';if(daily&&source!=='deadline')$('taskDeadline').value=shiftDate($('taskStart').value||today(),Number($('taskDuration').value||30)-1);if(daily&&source==='deadline'){const start=parseDate($('taskStart').value||today()),end=parseDate($('taskDeadline').value||$('taskStart').value||today());$('taskDuration').value=String(clamp(Math.floor((end-start)/86400000)+1,1,730));}}
async function saveProject(e){e.preventDefault();const title=$('projectTitle').value.trim();if(!title)return toast('Enter a project name.');const id=$('projectId').value,old=projectById(id),payload={title,description:$('projectDescription').value.trim(),deadline:$('projectDeadline').value,status:$('projectStatus').value};const ok=await commit(()=>{if(old)Object.assign(old,payload);else data.projects.push({id:uid(),...payload,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});},old?'Project updated.':'Project created.');if(!ok)return;const newId=old?.id||data.projects[data.projects.length-1]?.id;selectedProjectId=newId||'';closeModal('projectModal');setView('projects');}
async function saveGoal(e){e.preventDefault();const title=$('goalTitle').value.trim(),projectId=$('goalProjectId').value,startDate=$('goalStart').value,deadline=$('goalDeadline').value;if(!title||!projectById(projectId)||!validDate(startDate)||!validDate(deadline)||deadline<startDate){toast('Enter a title and a valid goal timeline.');return;}const id=$('goalId').value,old=goalById(id),payload={projectId,title,description:$('goalDescription').value.trim(),startDate,deadline,weight:clamp(+$('goalWeight').value||1,1,10),status:$('goalStatus').value};const ok=await commit(()=>{if(old)Object.assign(old,payload);else data.goals.push({id:uid(),...payload,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});},old?'Goal updated.':'Goal created.');if(!ok)return;closeModal('goalModal');render();}
async function saveTask(e){e.preventDefault();const title=$('taskTitle').value.trim(),goalId=$('taskGoalId').value,startDate=$('taskStart').value,repeat=$('taskRepeat').value,taskId=$('taskId').value,old=taskById(taskId);if(!title||!goalById(goalId)||!validDate(startDate)){toast('Choose a goal and valid task date.');return;}if(old){const delta=Math.round((parseDate(startDate)-parseDate(old.startDate))/86400000);const ok=await commit(()=>{old.title=title;old.goalId=goalId;old.startDate=startDate;old.priority=$('taskPriority').value;old.estimate=clamp(+$('taskEstimate').value||0,0,1440);old.notes=$('taskNotes').value.trim();if(delta) data.occurrences.filter(o=>o.taskId===old.id).forEach(o=>{o.date=shiftDate(o.date,delta);});},'Task updated.');if(ok){closeModal('taskModal');render();}return;}
 let duration=1;if(repeat==='daily'){const end=$('taskDeadline').value;if(!validDate(end)||end<startDate){toast('Choose an end date after the first date.');return;}duration=Math.floor((parseDate(end)-parseDate(startDate))/86400000)+1;if(duration>730){toast('A recurring task can run for up to 730 days.');return;}}
 const newTask={id:uid(),title,goalId,startDate,repeat,durationDays:duration,priority:$('taskPriority').value,estimate:clamp(+$('taskEstimate').value||0,0,1440),notes:$('taskNotes').value.trim(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};const occ=addOccurrences(newTask);const ok=await commit(()=>{data.tasks.push(newTask);data.occurrences.push(...occ);},repeat==='daily'?`Daily task scheduled for ${duration} days.`:'Task added to the goal.');if(ok){closeModal('taskModal');render();}}
function deleteTask(id){const t=taskById(id);if(!t)return;askConfirm(`Delete “${t.title}” and its scheduled completion history?`,()=>commit(()=>{data.tasks=data.tasks.filter(x=>x.id!==id);data.occurrences=data.occurrences.filter(o=>o.taskId!==id);},'Task deleted.'));}
function deleteGoal(id){const g=goalById(id);if(!g)return;askConfirm(`Delete goal “${g.title}” and all tasks beneath it?`,()=>commit(()=>{const ids=data.tasks.filter(t=>t.goalId===id).map(t=>t.id);data.occurrences=data.occurrences.filter(o=>!ids.includes(o.taskId));data.tasks=data.tasks.filter(t=>t.goalId!==id);data.goals=data.goals.filter(x=>x.id!==id);},'Goal deleted.'));}
function deleteProject(id){const p=projectById(id);if(!p)return;askConfirm(`Delete project “${p.title}”, its goals, tasks and task history?`,()=>commit(()=>{const gids=data.goals.filter(g=>g.projectId===id).map(g=>g.id),tids=data.tasks.filter(t=>gids.includes(t.goalId)).map(t=>t.id);data.occurrences=data.occurrences.filter(o=>!tids.includes(o.taskId));data.tasks=data.tasks.filter(t=>!tids.includes(t.id));data.goals=data.goals.filter(g=>g.projectId!==id);data.projects=data.projects.filter(x=>x.id!==id);selectedProjectId='';},'Project and its contents deleted.'));}
function toggleOccurrence(id){const occ=occById(id);if(!occ||occ.date>today()){if(occ)toast('You can complete this task on its scheduled date.');return;}const next=!occ.done;commit(()=>{occ.done=next;occ.completedAt=next?new Date().toISOString():null;},next?'Task completed.':'Task reopened.');}
function editTask(id){const t=taskById(id);if(t)openTaskEditor(t.startDate,t.goalId,t);}
function editGoal(id){const g=goalById(id);if(g)openGoalEditor(g.projectId,g);}
function editProject(id){const p=projectById(id);if(p)openProjectEditor(p);}
function eventAction(e){const b=e.target.closest('[data-action]');if(!b)return;const {action,id}=b.dataset;if(action==='toggle-occ')toggleOccurrence(id);else if(action==='edit-task')editTask(id);else if(action==='delete-task')deleteTask(id);else if(action==='edit-goal')editGoal(id);else if(action==='delete-goal')deleteGoal(id);else if(action==='edit-project')editProject(id);else if(action==='delete-project')deleteProject(id);else if(action==='select-project'){selectedProjectId=id;renderProjects();}else if(action==='add-project-goal')openGoalEditor(id);else if(action==='add-goal-task')openTaskEditor(today(),id);}
function exportBackup(){const payload={...data,version:5,exportedAt:new Date().toISOString()};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`zeno-backup-${today()}.json`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);toast('Zeno backup downloaded.');}
function importBackup(file){if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const parsed=JSON.parse(reader.result);const restored=parsed.version===5?cleanState(parsed):migrateOld(parsed);askConfirm('Restore this backup and replace the current Zeno data?',async()=>{const previous=cloneData(data);data=restored;if(!await persist(restored)){data=previous;render();toast('Restore failed. Your current workspace is unchanged.');return;}selectedProjectId='';render();toast('Backup restored successfully.');});}catch(e){console.error(e);toast('This is not a supported Zeno backup.');}finally{$('restoreInput').value='';}};reader.onerror=()=>toast('Could not read backup.');reader.readAsText(file);}
function setTimerPreset(minutes){if(timer.running)return;timer.duration=minutes*60;timer.left=timer.duration;document.querySelectorAll('[data-minutes]').forEach(b=>b.classList.toggle('active',Number(b.dataset.minutes)===minutes));updateTimerDisplay();}
function updateTimerDisplay(){const mm=String(Math.floor(timer.left/60)).padStart(2,'0'),ss=String(timer.left%60).padStart(2,'0');$('timerTime').textContent=`${mm}:${ss}`;$('timerRing').style.setProperty('--timer-p',`${100*(timer.duration-timer.left)/timer.duration}%`);$('timerStart').textContent=timer.running?'Pause':'Start focus';}
function startTimer(){if(timer.running){clearInterval(timer.interval);timer.running=false;updateTimerDisplay();return;}timer.running=true;updateTimerDisplay();timer.interval=setInterval(()=>{timer.left--;if(timer.left<=0){clearInterval(timer.interval);timer.running=false;timer.left=0;updateTimerDisplay();recordFocus();toast('Focus session complete.');return;}updateTimerDisplay();},1000);}
async function recordFocus(){const taskId=$('focusTask').value,minutes=Math.round(timer.duration/60);await commit(()=>data.focusSessions.push({id:uid(),date:today(),minutes,taskId,mode:'Focus',updatedAt:new Date().toISOString()}),'Focus session saved.');}
function resetTimer(){clearInterval(timer.interval);timer.running=false;timer.left=timer.duration;updateTimerDisplay();}
function quickCommands(q=''){
 const base=[['Home','home','Dashboard'],['Projects','projects','Project workspace'],['Planner','planner','Calendar and task scheduling'],['Focus','focus','Focus timer'],['Insights','insights','Analytics'],['Notes','notes','Your notes and journal history'],['Journey','journey','Projects and goal milestones'],['Activity','activity','Chronological workspace history'],['Weekly review','review','Review the last seven days'],['New project','new-project','Create a project'],['New goal','new-goal','Create a goal in a project'],['Add task','new-task','Add an independent task for a day'],['New note','new-note','Capture a thought']];
 const term=String(q||'').trim().toLowerCase(),list=base.filter(x=>(x[0]+' '+x[2]).toLowerCase().includes(term)).map(x=>({label:x[0],cmd:x[1],hint:x[2]}));
 if(term.length>=2){
  const add=(label,cmd,hint)=>{if(list.length<18)list.push({label,cmd,hint});};
  data.projects.filter(x=>(x.title+' '+x.description).toLowerCase().includes(term)).slice(0,4).forEach(x=>add(x.title,'project:'+x.id,'Project'));
  data.goals.filter(x=>(x.title+' '+x.description).toLowerCase().includes(term)).slice(0,4).forEach(x=>add(x.title,'goal:'+x.id,'Goal milestone'));
  data.tasks.filter(x=>(x.title+' '+x.notes).toLowerCase().includes(term)).slice(0,4).forEach(x=>add(x.title,'task:'+x.id,'Task'));
  data.notes.filter(x=>(x.title+' '+x.body).toLowerCase().includes(term)).slice(0,5).forEach(x=>add(x.title,'note:'+x.id,'Saved note'));
 }
 $('commandResults').innerHTML=list.length?list.slice(0,18).map(x=>`<button class="palette-result" data-command="${esc(x.cmd)}"><span>${esc(x.label)}</span><small>${esc(x.hint)}</small></button>`).join(''):empty('No match.','Search pages, projects, goals, tasks and saved notes.');
}
function runCommand(cmd){
 closeModal('commandModal');
 if(['home','projects','planner','focus','insights','notes','journey','activity','review'].includes(cmd)){setView(cmd);return;}
 if(cmd==='new-project'){openProjectEditor();return;}
 if(cmd==='new-goal'){if(selectedProjectId)openGoalEditor(selectedProjectId);else{toast('Open a project first.');setView('projects');}return;}
 if(cmd==='new-task'){openTaskEditor();return;}
 if(cmd==='new-note'){setView('notes');createNewNote();return;}
 if(cmd.startsWith('note:')){selectedNoteId=cmd.slice(5);setView('notes');return;}
 if(cmd.startsWith('project:')){selectedProjectId=cmd.slice(8);setView('projects');return;}
 if(cmd.startsWith('goal:')){const g=goalById(cmd.slice(5));if(g){selectedProjectId=g.projectId;setView('projects');}return;}
 if(cmd.startsWith('task:')){const t=taskById(cmd.slice(5));if(t){if(t.scope==='personal')openTaskEditor(t.startDate,'',t);else{selectedProjectId=goalById(t.goalId)?.projectId||'';setView('projects');}}}
}
function wire(){document.querySelectorAll('.nav-btn').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.go)));document.addEventListener('click',e=>{eventAction(e);const close=e.target.closest('[data-close]');if(close)closeModal(close.dataset.close);if(e.target.classList.contains('modal'))closeModal(e.target.id);});
const sidebarApp=$('app'),sidebarToggle=$('collapseBtn');let savedCollapsed=false;try{savedCollapsed=localStorage.getItem('zeno.sidebar.collapsed')==='true';}catch(error){console.warn('Sidebar preference unavailable:',error);}const setSidebarCollapsed=collapsed=>{sidebarApp.classList.toggle('collapsed',collapsed);if(sidebarToggle){const label=collapsed?'Expand sidebar':'Collapse sidebar';sidebarToggle.setAttribute('aria-expanded',String(!collapsed));sidebarToggle.setAttribute('aria-label',label);sidebarToggle.title=label;}};setSidebarCollapsed(savedCollapsed);sidebarToggle?.addEventListener('click',()=>{const collapsed=!sidebarApp.classList.contains('collapsed');setSidebarCollapsed(collapsed);try{localStorage.setItem('zeno.sidebar.collapsed',String(collapsed));}catch(error){console.warn('Sidebar preference could not be saved:',error);}});$('createProject').addEventListener('click',()=>openProjectEditor());$('homeAddTask').addEventListener('click',()=>openTaskEditor(today()));$('plannerAddTask').addEventListener('click',()=>openTaskEditor(selectedDate));$('addSelectedDateTask').addEventListener('click',()=>openTaskEditor(selectedDate));$('quickProject').addEventListener('click',()=>openProjectEditor());$('quickFocus').addEventListener('click',()=>setView('focus'));$('quickInsights').addEventListener('click',()=>setView('insights'));
$('projectForm').addEventListener('submit',saveProject);$('goalForm').addEventListener('submit',saveGoal);$('taskForm').addEventListener('submit',saveTask);$('taskRepeat').addEventListener('change',updateRepeatFields);$('taskStart').addEventListener('change',()=>updateRepeatFields('start'));$('taskDuration').addEventListener('change',()=>updateRepeatFields('duration'));$('taskDeadline').addEventListener('change',()=>updateRepeatFields('deadline'));$('confirmYes').addEventListener('click',runConfirm);
$('prevMonth').addEventListener('click',()=>{viewMonth=new Date(viewMonth.getFullYear(),viewMonth.getMonth()-1,1);renderPlanner();});$('nextMonth').addEventListener('click',()=>{viewMonth=new Date(viewMonth.getFullYear(),viewMonth.getMonth()+1,1);renderPlanner();});
$('timerStart').addEventListener('click',startTimer);$('timerReset').addEventListener('click',resetTimer);document.querySelectorAll('[data-minutes]').forEach(b=>b.addEventListener('click',()=>setTimerPreset(Number(b.dataset.minutes))));document.querySelectorAll('[data-chart]').forEach(b=>b.addEventListener('click',()=>{chartMode=b.dataset.chart;document.querySelectorAll('[data-chart]').forEach(x=>x.classList.toggle('active',x===b));renderInsights();}));
$('backupBtn').addEventListener('click',exportBackup);$('restoreBtn')?.addEventListener('click',()=>$('restoreInput')?.click());$('restoreInput')?.addEventListener('change',e=>{if(e.target.files?.[0])importBackup(e.target.files[0]);e.target.value='';});
$('commandBtn').addEventListener('click',()=>{openModal('commandModal');$('commandInput').value='';quickCommands();$('commandInput').focus();});$('commandInput').addEventListener('input',e=>quickCommands(e.target.value));$('commandResults').addEventListener('click',e=>{const b=e.target.closest('[data-command]');if(b)runCommand(b.dataset.command);});document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('commandBtn').click();}if(e.key==='Escape')document.querySelectorAll('.modal.show').forEach(m=>closeModal(m.id));});
// The prototype is single-device; users can export a portable backup at any time.
}

/* ---------------- ZENO TRACKER ENHANCEMENTS ----------------
   Preserve existing workspace records and recurring-task history. */
function cleanState(raw){
 const d=defaultData(); if(!raw||typeof raw!=='object') return d;
 const now=new Date().toISOString();
 d.projects=Array.isArray(raw.projects)?raw.projects.filter(x=>x&&x.id&&x.title).map(x=>({...x,id:String(x.id),title:String(x.title).slice(0,100),description:String(x.description||'').slice(0,500),status:['active','planned','on-hold','completed'].includes(x.status)?x.status:'active',deadline:validDate(x.deadline)?x.deadline:'',createdAt:x.createdAt||now,updatedAt:x.updatedAt||now})):[];
 const projectIds=new Set(d.projects.map(p=>p.id));
 d.goals=Array.isArray(raw.goals)?raw.goals.filter(x=>x&&x.id&&x.title).map(x=>({...x,id:String(x.id),projectId:String(x.projectId||''),title:String(x.title).slice(0,120),description:String(x.description||'').slice(0,500),startDate:validDate(x.startDate)?x.startDate:today(),deadline:validDate(x.deadline)?x.deadline:today(),weight:clamp(+x.weight||1,1,10),status:['active','paused'].includes(x.status)?x.status:'active',createdAt:x.createdAt||now,updatedAt:x.updatedAt||now})):[];
 const goalIds=new Set(d.goals.map(g=>g.id));
 d.tasks=Array.isArray(raw.tasks)?raw.tasks.filter(x=>x&&x.id&&x.title).map(x=>{const goalId=String(x.goalId||'');const scope=x.scope==='personal'||!goalId?'personal':'goal';return {...x,id:String(x.id),title:String(x.title).slice(0,120),scope,goalId:scope==='goal'?goalId:'',startDate:validDate(x.startDate)?x.startDate:validDate(x.date)?x.date:today(),repeat:scope==='goal'&&['daily','weekly'].includes(x.repeat)?x.repeat:'once',weekdays:Array.isArray(x.weekdays)?[...new Set(x.weekdays.map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort((a,b)=>a-b):[1,2,3,4,5],durationDays:clamp(+x.durationDays||1,1,730),priority:['high','medium','low'].includes(x.priority)?x.priority:'medium',estimate:clamp(+x.estimate||0,0,1440),notes:String(x.notes||'').slice(0,500),sortOrder:Number.isFinite(+x.sortOrder)?+x.sortOrder:null,weight:clamp(+x.weight||1,1,10),pinned:!!x.pinned,createdAt:x.createdAt||now,updatedAt:x.updatedAt||now};}).filter(t=>t.scope==='personal'||goalIds.has(t.goalId)):[];
 const taskIds=new Set(d.tasks.map(t=>t.id));
 d.occurrences=Array.isArray(raw.occurrences)?raw.occurrences.filter(x=>x&&x.id&&x.taskId&&validDate(x.date)&&taskIds.has(String(x.taskId))).map((x,i)=>({...x,id:String(x.id),taskId:String(x.taskId),date:x.date,done:!!x.done,completedAt:x.completedAt||null,sortOrder:Number.isFinite(+x.sortOrder)?+x.sortOrder:i,updatedAt:x.updatedAt||now})):[];
 d.occurrences=ZenoTaskSchedule.dedupeOccurrences(d.occurrences, d.tasks);
 d.focusSessions=Array.isArray(raw.focusSessions)?raw.focusSessions.filter(x=>x&&validDate(x.date)).map(x=>{const seconds=Number.isFinite(+x.seconds)?clamp(+x.seconds,0,43200):clamp((+x.minutes||0)*60,0,43200);return {...x,id:String(x.id||uid()),date:x.date,seconds,minutes:seconds/60,taskId:String(x.taskId||''),mode:String(x.mode||'Focus'),sessionId:String(x.sessionId||''),updatedAt:x.updatedAt||now};}):[];
 d.tombstones=Array.isArray(raw.tombstones)?raw.tombstones.filter(x=>x&&x.id&&x.type&&x.deletedAt).map(x=>({...x,id:String(x.id),type:String(x.type),deletedAt:String(x.deletedAt)})):[];
 const prefs=raw.settings&&typeof raw.settings==='object'?raw.settings:{};d.settings={timeZone:typeof prefs.timeZone==='string'?prefs.timeZone:'auto',locale:typeof prefs.locale==='string'?prefs.locale:'auto',weekStart:['auto',0,1,6,'0','1','6'].includes(prefs.weekStart)?String(prefs.weekStart):'auto',dailyFocusTargetMinutes:clamp(+prefs.dailyFocusTargetMinutes||180,15,720),...(typeof prefs.lastBackupAt==='string'?{lastBackupAt:prefs.lastBackupAt}:{})};
 d.notes=Array.isArray(raw.notes)?raw.notes.filter(x=>x&&x.id).map(x=>({id:String(x.id),title:String(x.title||'Untitled note').slice(0,120),body:String(x.body||'').slice(0,30000),projectId:projectIds.has(String(x.projectId||''))?String(x.projectId):'',goalId:goalIds.has(String(x.goalId||''))?String(x.goalId):'',pinned:!!x.pinned,tags:Array.isArray(x.tags)?[...new Set(x.tags.map(v=>String(v).slice(0,24)).filter(Boolean))].slice(0,8):[],createdAt:x.createdAt||now,updatedAt:x.updatedAt||x.createdAt||now})):[ ];
 d.activity=Array.isArray(raw.activity)?raw.activity.filter(x=>x&&x.id&&x.title).map(x=>({id:String(x.id),type:['tasks','projects','notes','focus','workspace'].includes(x.type)?x.type:'workspace',title:String(x.title).slice(0,180),detail:String(x.detail||'').slice(0,240),createdAt:x.createdAt||now,entityId:String(x.entityId||'')})).slice(-500):[];
 return d;
}
function focusSessionSeconds(session){return Number.isFinite(+session.seconds)?Math.max(0,+session.seconds):Math.max(0,(+session.minutes||0)*60);}
function totalFocusSeconds(date){const saved=data.focusSessions.filter(s=>s.date===date).reduce((n,s)=>n+focusSessionSeconds(s),0);const pending=timer.sessionId&&timer.startDate===date&&!data.focusSessions.some(s=>s.sessionId===timer.sessionId)?currentTimerElapsed():0;return saved+pending;}
function formatFocusSeconds(seconds){seconds=Math.max(0,Math.round(seconds));const h=Math.floor(seconds/3600),m=Math.floor((seconds%3600)/60),s=seconds%60;if(h)return `${h}h ${m}m`;if(m)return `${m}m`;return `${s}s`;}
function addOccurrences(task){const endDate=task.repeat==='once'?task.startDate:shiftDate(task.startDate,Math.max(0,task.durationDays-1));const dates=ZenoTaskSchedule.buildScheduleDates({startDate:task.startDate,endDate,repeat:task.repeat,weekdays:task.weekdays});return dates.map(date=>({id:uid(),taskId:task.id,date,done:false,completedAt:null,sortOrder:data.occurrences.filter(o=>o.date===date).length,updatedAt:new Date().toISOString()}));}
function tasksForGoal(goalId){return data.tasks.filter(t=>t.scope!=='personal'&&t.goalId===goalId).sort((a,b)=>(a.sortOrder??999999)-(b.sortOrder??999999)||a.title.localeCompare(b.title));}
function occurrencesOn(date){return data.occurrences.filter(o=>o.date===date).map(o=>{const task=taskById(o.taskId);return {occ:o,task,goal:task?.goalId?goalById(task.goalId):null};}).filter(x=>x.task&&(x.task.scope==='personal'||x.goal)).sort((a,b)=>{const ao=Number.isFinite(+a.occ.sortOrder)?+a.occ.sortOrder:999999,bo=Number.isFinite(+b.occ.sortOrder)?+b.occ.sortOrder:999999;return ao-bo||({high:0,medium:1,low:2}[a.task.priority]-({high:0,medium:1,low:2}[b.task.priority]))||a.task.title.localeCompare(b.task.title);});}
function dayStats(date){const list=occurrencesOn(date);const done=list.filter(x=>x.occ.done).length;return {total:list.length,done,pct:list.length?Math.round(done/list.length*100):0,list};}
function weekFocus(){let seconds=0;for(let i=0;i<7;i++)seconds+=totalFocusSeconds(shiftDate(today(),-i));return seconds/60;}
function taskMarkup(x){
 const {occ,task,goal}=x,personal=task.scope==='personal';
 const manager=personal?`<button class="tool-btn" data-action="edit-task" data-id="${esc(task.id)}" title="Edit personal task" aria-label="Edit ${esc(task.title)}">✎</button><button class="tool-btn delete" data-action="delete-task" data-id="${esc(task.id)}" title="Delete personal task" aria-label="Delete ${esc(task.title)}">×</button>`:`<button class="btn small task-manage" data-action="open-task-goal" data-id="${esc(task.id)}">Manage goal ↗</button>`;
 return `<div class="task-row ${occ.done?'done':''}" draggable="true" data-occurrence-id="${esc(occ.id)}" data-date="${esc(occ.date)}"><span class="drag-grip" aria-hidden="true" title="Drag to reorder">⠿</span><button class="task-order" data-action="move-occ-up" data-id="${esc(occ.id)}" aria-label="Move task up">↑</button><button class="task-check ${occ.done?'checked':''}" data-action="toggle-occ" aria-pressed="${occ.done?'true':'false'}" data-id="${esc(occ.id)}" aria-label="${occ.done?'Mark incomplete':'Mark complete'}"><span>${occ.done?'✓':''}</span></button><div class="task-main"><div class="task-name">${esc(task.title)}</div><div class="task-meta"><span class="task-type-pill">${personal?'PERSONAL · DAY TASK':'GOAL TASK'}</span>${goal?`<span>${esc(goal.title)}</span>`:''}<span>· ${esc(task.repeat==='weekly'?'WEEKLY':task.repeat==='daily'?'DAILY':'ONCE')}</span>${task.estimate?`<span>· ${task.estimate} MIN</span>`:''}</div></div><div class="task-tools"><button class="task-order" data-action="move-occ-down" data-id="${esc(occ.id)}" aria-label="Move task down">↓</button>${personal?`<button class="tool-btn" data-action="reschedule-tomorrow" data-id="${esc(occ.id)}" title="Move to tomorrow" aria-label="Move ${esc(task.title)} to tomorrow">↗</button>`:''}${manager}</div></div>`;
}
function taskGroupsMarkup(date){
 const s=dayStats(date),personal=s.list.filter(x=>x.task.scope==='personal'),goal=s.list.filter(x=>x.task.scope!=='personal');
 if(!s.list.length)return empty('A clear day.','Add a personal task here, or create goal tasks inside Projects.');
 let html='';
 if(personal.length)html+=`<div class="task-group"><div class="task-group-title"><b>Personal tasks</b><span>${personal.filter(x=>x.occ.done).length}/${personal.length} complete</span></div>${personal.map(taskMarkup).join('')}</div>`;
 if(goal.length)html+=`<div class="task-group"><div class="task-group-title"><b>Goal commitments</b><span>${goal.filter(x=>x.occ.done).length}/${goal.length} complete</span></div>${goal.map(taskMarkup).join('')}</div>`;
 return `<div class="task-groups">${html}</div>`;
}
function goalTaskMarkup(task,index,total){const occ=occurrencesForTask(task.id),completed=occ.filter(o=>o.done).length;return `<div class="goal-task-row" draggable="true" data-goal-task-id="${esc(task.id)}" data-goal-id="${esc(task.goalId)}"><span class="drag-grip">⠿</span><button class="task-order" data-action="move-goal-up" data-id="${esc(task.id)}" aria-label="Move goal task up" ${index===0?'disabled':''}>↑</button><div class="task-main"><div class="task-name">${esc(task.title)}</div><div class="task-meta"><span>${esc(task.repeat==='weekly'?`WEEKLY · ${(task.weekdays||[]).map(day=>['SUN','MON','TUE','WED','THU','FRI','SAT'][day]).filter(Boolean).join(', ')||'SELECT DAYS'} · THROUGH ${dateLabel(shiftDate(task.startDate,Math.max(0,Number(task.durationDays||1)-1)),{month:'short',day:'numeric'})}`:task.repeat==='daily'?`DAILY · THROUGH ${dateLabel(shiftDate(task.startDate,Math.max(0,Number(task.durationDays||1)-1)),{month:'short',day:'numeric'})}`:`ONE-TIME · ${dateLabel(task.startDate)}`)}</span><span>· ${completed}/${occ.length} COMPLETE</span></div></div><div class="task-tools"><button class="task-order" data-action="move-goal-down" data-id="${esc(task.id)}" aria-label="Move goal task down" ${index===total-1?'disabled':''}>↓</button><button class="tool-btn" data-action="edit-task" data-id="${esc(task.id)}" title="Edit goal task">✎</button><button class="tool-btn delete" data-action="delete-task" data-id="${esc(task.id)}" title="Delete goal task">×</button></div></div>`;}
function goalMarkup(g){const count=goalCounts(g),pct=goalProgress(g),tasks=tasksForGoal(g.id);return `<article class="goal-card" data-goal-id="${esc(g.id)}"><div class="project-top"><div><h3>${esc(g.title)}</h3><p>${esc(g.description||'A meaningful step within this project.')}</p></div><div class="goal-actions"><button class="tool-btn" data-action="edit-goal" data-id="${esc(g.id)}" title="Edit goal">✎</button><button class="tool-btn delete" data-action="delete-goal" data-id="${esc(g.id)}" title="Delete goal">×</button></div></div><div class="progress-row"><span>${count.done} / ${count.total} SCHEDULED ACTIONS</span><strong>${pct}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><div class="project-meta"><span>${esc(dateLabel(g.startDate,{month:'short',day:'numeric'}))} — ${esc(dateLabel(g.deadline,{month:'short',day:'numeric',year:'numeric'}))}</span><span>WEIGHT ${g.weight}</span></div><div class="goal-tasks"><div class="goal-tasks-head"><b>Tasks under this goal</b><div class="goal-task-add-actions"><button class="btn small" data-action="add-goal-task" data-id="${esc(g.id)}">＋ Add goal task</button></div></div><div class="task-list">${tasks.length?tasks.map((t,i)=>goalTaskMarkup(t,i,tasks.length)).join(''):empty('No tasks yet','Add the recurring actions that will move this goal forward.')}</div></div></article>`;}
function renderStreakFlame(days){
 const host=$('streakFlame');if(!host)return;
 const active=Number(days)>0;
 const size=active?(days===1?18:days<4?21:days<7?25:days<14?30:days<30?35:days<60?41:48):20;
 const height=Math.round(size*1.32);
 host.className='streak-flame';
 host.style.width=size+'px';host.style.height=height+'px';
 host.setAttribute('data-active',String(active));
 host.setAttribute('aria-label',active?days+' day streak flame':'No active streak flame');
 host.innerHTML='<svg viewBox="0 0 64 84" role="img" aria-hidden="true">'+
 '<defs><linearGradient id="zenoStreakOuter" x1="0" y1="0" x2="0.15" y2="1"><stop offset="0%" stop-color="#FFF27A"/><stop offset="38%" stop-color="#FFB52E"/><stop offset="72%" stop-color="#F66B24"/><stop offset="100%" stop-color="#D92F23"/></linearGradient><linearGradient id="zenoStreakInner" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFF9C7"/><stop offset="58%" stop-color="#FFE36C"/><stop offset="100%" stop-color="#FF8B27"/></linearGradient></defs>'+
 '<path d="M34 3C38 17 27 23 30 36C22 31 20 24 21 17C8 31 7 46 14 61C20 76 37 83 50 72C64 59 57 39 47 24C47 36 42 41 38 44C42 29 43 17 34 3Z" fill="url(#zenoStreakOuter)"/>'+
 '<path d="M32 42C24 51 27 61 32 66C38 72 47 66 45 58C44 53 40 50 39 43C37 48 34 50 32 52C34 48 34 45 32 42Z" fill="url(#zenoStreakInner)"/>'+
 '<path d="M31 58C28 62 30 68 34 69C38 69 39 64 36 60C35 58 33 57 33 54Z" fill="#FFF9D8"/></svg>';
}
function renderHome(){const now=new Date(),hour=now.getHours(),greeting=hour<12?'Good morning.':hour<17?'Good afternoon.':'Good evening.';$('greeting').textContent=greeting;$('greetingSub').textContent='Quiet focus. Meaningful progress.';const st=streakStats();$('streakNow').textContent=st.current;$('streakBest').textContent=st.best;renderStreakFlame(st.current);const s=dayStats(today());$('todayCount').textContent=`${s.total} TASK${s.total===1?'':'S'}`;$('homeTasks').innerHTML=taskGroupsMarkup(today());$('todaySummary').textContent=`${s.done} / ${s.total} completed`;$('todayPct').textContent=`${s.pct}%`;$('todayProgress').style.width=`${s.pct}%`;const focus=weekFocus()*60;$('weekFocus').textContent=formatFocusSeconds(focus);$('activeProjects').textContent=data.projects.filter(p=>p.status==='active').length;const active=data.projects.filter(p=>p.status==='active').slice(0,3);$('homeProjects').innerHTML=active.length?active.map(p=>`<div style="margin-bottom:13px"><div class="progress-row"><strong>${esc(p.title)}</strong><span>${projectProgress(p)}%</span></div><div class="progress-track"><div class="progress-fill" style="width:${projectProgress(p)}%"></div></div><div class="small-text" style="margin-top:5px">${goalsForProject(p.id).length} goals</div></div>`).join(''):'<div class="empty"><strong>No project yet.</strong>Create a project, define its goals and begin.</div>';}
function renderPlanner(){const y=viewMonth.getFullYear(),m=viewMonth.getMonth();$('monthLabel').textContent=viewMonth.toLocaleDateString(appLocale(),{month:'long',year:'numeric'});const grid=$('calendarGrid');grid.innerHTML='';calendarWeekLabels().forEach(w=>grid.appendChild(Object.assign(document.createElement('div'),{className:'weekday',textContent:w})));const first=new Date(y,m,1,12),offset=(first.getDay()-calendarWeekStart()+7)%7,days=new Date(y,m+1,0).getDate(),rows=Math.ceil((offset+days)/7);for(let i=0;i<rows*7;i++){const n=i-offset+1,d=new Date(y,m,n,12),k=dateKey(d),inMonth=n>=1&&n<=days,s=dayStats(k),b=document.createElement('button');b.type='button';b.className=`cal-day${inMonth?'':' outside'}${k===today()?' today':''}${k===selectedDate?' selected':''}`;b.textContent=String(d.getDate());if(s.total){const dots=document.createElement('span');dots.className='dots';for(let j=0;j<Math.min(s.total,4);j++){const dot=document.createElement('i');if(j<s.done)dot.className='done';dots.appendChild(dot);}b.appendChild(dots);}b.title=`${dateLabel(k,{month:'long',day:'numeric'})} · ${s.done}/${s.total}`;b.addEventListener('click',()=>{selectedDate=k;renderPlanner();});grid.appendChild(b);}const s=dayStats(selectedDate);$('selectedDateTitle').textContent=selectedDate===today()?"Today's tasks":dateLabel(selectedDate,{weekday:'long',month:'long',day:'numeric'});$('selectedDateCaption').textContent=`${s.done} of ${s.total} scheduled tasks complete.`;$('selectedTaskCount').textContent=`${s.total} TASK${s.total===1?'':'S'}`;$('selectedTasks').innerHTML=taskGroupsMarkup(selectedDate);}
function renderFocus(){const old=$('focusTask').value;$('focusTask').innerHTML='<option value="">General focus session</option>'+data.tasks.map(t=>`<option value="${esc(t.id)}">${t.scope==='personal'?'Personal':'Goal'} · ${esc(t.title)}</option>`).join('');if(taskById(old))$('focusTask').value=old;updateFocusCounters();updateTimerDisplay();}
function chartData(metric=insightMetric,range=insightRange){const arr=[];for(let i=range-1;i>=0;i--){const date=shiftDate(today(),-i),s=dayStats(date),focus=totalFocusSeconds(date);arr.push({date,pct:s.pct,done:s.done,total:s.total,focusSeconds:focus,value:metric==='focus'?focus/60:s.done});}return arr;}
function chartAxisLabel(v,metric){return metric==='focus'?`${Number(v.toFixed(1))}m`:String(Math.round(v));}
function renderLineChart(arr,metric=insightMetric){return renderBezierLineChart(arr,metric);}
function renderHistogram(arr,metric=insightMetric){const w=900,h=260,pad={l:52,r:20,t:18,b:36},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b,step=cw/arr.length,bw=step*.58,maxRaw=Math.max(1,...arr.map(x=>x.value)),max=Math.max(4,Math.ceil(maxRaw/4)*4);let out='';for(let i=0;i<=4;i++){const v=max*i/4,y=pad.t+ch-(v/max)*ch;out+=`<line class="chart-gridline" x1="${pad.l}" y1="${y}" x2="${w-pad.r}" y2="${y}"/><text class="chart-axis" x="${pad.l-10}" y="${y+4}" text-anchor="end">${chartAxisLabel(v,metric)}</text>`;}arr.forEach((a,i)=>{const x=pad.l+i*step+(step-bw)/2,bh=ch*a.value/max,y=pad.t+ch-bh;out+=`<rect class="chart-bar-bg" x="${x}" y="${pad.t}" width="${bw}" height="${ch}" rx="5"/><rect class="chart-bar" x="${x}" y="${y}" width="${bw}" height="${bh}" rx="5"><title>${a.date}: ${metric==='focus'?formatFocusSeconds(a.focusSeconds):`${a.done} of ${a.total} tasks`}</title></rect><text class="chart-axis" x="${x+bw/2}" y="${h-8}" text-anchor="middle">${dateLabel(a.date,{day:'numeric'})}</text>`;});return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily ${metric==='focus'?'focus time':'tasks completed'} histogram">${out}</svg>`;}
function renderPie(arr,metric=insightMetric){if(metric==='tasks'){const total=arr.reduce((n,a)=>n+a.total,0),done=arr.reduce((n,a)=>n+a.done,0),pct=total?Math.round(done/total*100):0;if(!total)return empty('No task history yet.','Create tasks and complete them to build this chart.');return `<div class="pie-wrap"><div class="pie-ring" style="--done-angle:${pct*3.6}deg"><div class="pie-center"><strong>${pct}%</strong><span>COMPLETE</span></div></div><div class="legend-list"><div><i class="legend-dot"></i>Completed <b>${done}</b></div><div><i class="legend-dot pending"></i>Remaining <b>${Math.max(0,total-done)}</b></div><div class="small-text">Scheduled task occurrences across 14 days</div></div></div>`;}
 const active=arr.filter(a=>a.focusSeconds>0),total=active.reduce((n,a)=>n+a.focusSeconds,0);if(!total)return empty('No focus sessions yet.','Complete a focus session to build your time distribution.');const shades=['#fff','#ddd','#bbb','#999','#777','#555','#eee','#888','#ccc','#666','#aaa','#444','#f4f4f4','#707070'];let angle=0,stops=[],legend=[];active.forEach((a,i)=>{const pct=a.focusSeconds/total*100,start=angle,end=angle+pct;stops.push(`${shades[i%shades.length]} ${start.toFixed(2)}% ${end.toFixed(2)}%`);angle=end;legend.push(`<div><i class="legend-dot" style="background:${shades[i%shades.length]}"></i>${dateLabel(a.date,{weekday:'short',month:'short',day:'numeric'})} <b>${formatFocusSeconds(a.focusSeconds)}</b></div>`);});return `<div class="pie-wrap"><div class="pie-ring focus-pie" style="background:conic-gradient(${stops.join(',')})"><div class="pie-center"><strong>${formatFocusSeconds(total)}</strong><span>FOCUS TOTAL</span></div></div><div class="legend-list">${legend.join('')}<div class="small-text">Distribution across active days in the last 14 days</div></div></div>`;}
function renderInsights(){const tasks=chartData('tasks'),focus=chartData('focus'),arr=insightMetric==='focus'?focus:tasks,total=tasks.reduce((n,a)=>n+a.total,0),done=tasks.reduce((n,a)=>n+a.done,0),focus30=Array.from({length:30},(_,i)=>totalFocusSeconds(shiftDate(today(),-i))).reduce((n,v)=>n+v,0);$('insightRate').textContent=`${total?Math.round(done/total*100):0}%`;$('insightDone').textContent=String(done);$('insightFocus').textContent=formatFocusSeconds(focus30);$('insightGoals').textContent=data.goals.filter(g=>goalProgress(g)===100).length;document.querySelectorAll('[data-metric]').forEach(b=>b.classList.toggle('active',b.dataset.metric===insightMetric));document.querySelectorAll('[data-chart]').forEach(b=>b.classList.toggle('active',b.dataset.chart===chartMode));$('insightChartTitle').textContent=insightMetric==='focus'?'Daily focus time':'Daily tasks completed';$('insightChartHint').textContent=insightMetric==='focus'?'Total recorded focus time per day · last 14 days.':'Number of completed task occurrences per day · last 14 days.';const box=$('insightChart');box.innerHTML=chartMode==='line'?renderLineChart(arr,insightMetric):chartMode==='histogram'?renderHistogram(arr,insightMetric):renderPie(arr,insightMetric);const body=$('insightTable');body.innerHTML='';tasks.slice().reverse().forEach(a=>{const mins=totalFocusSeconds(a.date),tr=document.createElement('tr');[dateLabel(a.date,{weekday:'short',month:'short',day:'numeric'}),String(a.done),String(a.total),formatFocusSeconds(mins),a.total?`${a.pct}%`:'—'].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.appendChild(td);});body.appendChild(tr);});}
function openTaskEditor(date=today(),goalId='',task=null){if(task)goalId=task.goalId||'';const scope=task?(task.scope||'goal'):(goalId?'goal':'personal');$('taskId').value=task?.id||'';$('taskGoalId').innerHTML='<option value="">Select a goal</option>'+data.goals.map(g=>`<option value="${esc(g.id)}">${esc(projectById(g.projectId)?.title||'Project')} — ${esc(g.title)}</option>`).join('');$('taskScope').value=scope;$('taskScope').disabled=!!task;$('taskGoalId').value=goalId||'';$('taskTitle').value=task?.title||'';$('taskStart').value=task?.startDate||date;$('taskPriority').value=task?.priority||'medium';$('taskEstimate').value=task?.estimate??30;$('taskRepeat').value=task?.repeat||(scope==='goal'?'daily':'once');const goal=goalById(goalId),taskStart=task?.startDate||date;const goalSpan=goal&&goal.deadline>=taskStart?Math.floor((parseDate(goal.deadline)-parseDate(taskStart))/86400000)+1:30;const defaultDuration=clamp(goalSpan,1,730);$('taskDuration').value=task?.durationDays||defaultDuration;const defaultEnd=shiftDate(taskStart,Number($('taskDuration').value||defaultDuration)-1);$('taskDeadline').value=task?.repeat==='daily'?shiftDate(task.startDate,task.durationDays-1):defaultEnd;$('taskNotes').value=task?.notes||'';$('taskModalTitle').textContent=task?'Edit task':scope==='goal'?'Add a goal task':'Add a personal task';updateTaskScopeFields();updateRepeatFields();openModal('taskModal');}
function updateTaskScopeFields(){const scope=$('taskScope').value,isGoal=scope==='goal';$('taskScope').disabled=true;$('taskGoalWrap').classList.toggle('hidden',!isGoal);$('taskRepeatWrap').classList.toggle('hidden',!isGoal);$('taskGoalId').required=isGoal;$('taskRepeat').disabled=!isGoal;$('taskDuration').disabled=!isGoal;$('taskDeadline').disabled=!isGoal;if(!isGoal){$('taskRepeat').value='once';$('taskDurationWrap').classList.add('hidden');$('taskDeadlineWrap').classList.add('hidden');}else{if(!$('taskRepeat').value||$('taskRepeat').value==='once'&&!$('taskId').value)$('taskRepeat').value='daily';updateRepeatFields();}}
function updateRepeatFields(source='repeat'){const daily=$('taskScope').value==='goal'&&$('taskRepeat').value==='daily';$('taskDurationWrap').classList.toggle('hidden',!daily);$('taskDeadlineWrap').classList.toggle('hidden',!daily);if(daily&&source!=='deadline')$('taskDeadline').value=shiftDate($('taskStart').value||today(),Number($('taskDuration').value||30)-1);if(daily&&source==='deadline'){const start=parseDate($('taskStart').value||today()),end=parseDate($('taskDeadline').value||$('taskStart').value||today());$('taskDuration').value=String(clamp(Math.floor((end-start)/86400000)+1,1,730));}}
async function saveTask(e){e.preventDefault();const scope=$('taskScope').value,title=$('taskTitle').value.trim(),goalId=scope==='goal'?$('taskGoalId').value:'',startDate=$('taskStart').value,repeat=scope==='goal'?$('taskRepeat').value:'once',taskId=$('taskId').value,old=taskById(taskId);if(!title||!validDate(startDate)){toast('Enter a task name and a valid date.');return;}if(scope==='goal'&&!goalById(goalId)){toast('Choose the project goal this task belongs to.');return;}if(old&&old.scope!==scope){toast('Task type cannot be changed after creation.');return;}
 let duration=1,endDate=startDate;if(scope==='goal'&&repeat==='daily'){endDate=$('taskDeadline').value;if(!validDate(endDate)||endDate<startDate){toast('Choose a valid repeat-until date.');return;}duration=Math.floor((parseDate(endDate)-parseDate(startDate))/86400000)+1;if(duration>730){toast('A recurring goal task can run for up to 730 days.');return;}}
 const payload={title,scope,goalId,startDate,repeat,durationDays:duration,priority:$('taskPriority').value,estimate:clamp(+$('taskEstimate').value||0,0,1440),weight:scope==='goal'?clamp(+$('taskWeight').value||1,1,10):1,pinned:old?!!old.pinned:false,notes:$('taskNotes').value.trim()};
 if(old){const ok=await commit(()=>{Object.assign(old,payload);if(scope==='personal'){const occ=data.occurrences.find(o=>o.taskId===old.id);if(occ&&occ.date!==startDate){occ.date=startDate;occ.sortOrder=data.occurrences.filter(o=>o.date===startDate&&o.id!==occ.id).length;}}else{const current=data.occurrences.filter(o=>o.taskId===old.id);const history=current.filter(o=>o.done||o.date<today());const historyDates=new Set(history.map(o=>o.date));data.occurrences=data.occurrences.filter(o=>o.taskId!==old.id||historyDates.has(o.date));const scheduleStart=startDate<today()?today():startDate;const count=repeat==='daily'?Math.max(0,Math.floor((parseDate(endDate)-parseDate(scheduleStart))/86400000)+1):1;for(let i=0;i<count;i++){const date=repeat==='daily'?shiftDate(scheduleStart,i):scheduleStart;if(!historyDates.has(date)){const sortOrder=data.occurrences.filter(o=>o.date===date).length;data.occurrences.push({id:uid(),taskId:old.id,date,done:false,completedAt:null,sortOrder,updatedAt:new Date().toISOString()});}}}},'Task updated.');if(ok){closeModal('taskModal');render();}return;}
 const newTask={id:uid(),...payload,sortOrder:scope==='goal'?tasksForGoal(goalId).length:data.tasks.filter(t=>t.scope==='personal').length,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};const occ=addOccurrences(newTask);const ok=await commit(()=>{data.tasks.push(newTask);data.occurrences.push(...occ);},scope==='goal'?(repeat==='daily'?`Goal task scheduled for ${duration} days.`:'Goal task added.'):'Personal task added for this day.');if(ok){closeModal('taskModal');render();}}
function editTask(id,fromGoalSection=false){const task=taskById(id);if(!task)return;if(task.scope!=='personal'&&!fromGoalSection){openGoalForTask(task.id);return;}openTaskEditor(occurrencesForTask(id)[0]?.date||task.startDate,task.goalId||'',task);}
function deleteTask(id,fromGoalSection=false){const task=taskById(id);if(!task)return;if(task.scope!=='personal'&&!fromGoalSection){toast('Goal tasks are managed inside their Project.');return;}askConfirm(`Delete ${task.scope==='personal'?'personal':'goal'} task “${task.title}” and its completion history?`,()=>commit(()=>{data.tasks=data.tasks.filter(t=>t.id!==id);data.occurrences=data.occurrences.filter(o=>o.taskId!==id);},'Task deleted.'));}
function openGoalForTask(taskId){const task=taskById(taskId),goal=task?.goalId?goalById(task.goalId):null;if(!goal){toast('This task is not linked to a goal.');return;}selectedProjectId=goal.projectId;setView('projects');setTimeout(()=>document.querySelector(`[data-goal-id="${CSS.escape(goal.id)}"]`)?.scrollIntoView({behavior:'smooth',block:'center'}),80);}
function reorderOccurrence(id,delta){const current=occById(id),task=taskById(current?.taskId);if(!current||!task)return;const ordered=occurrencesOn(current.date).filter(x=>x.task.scope===task.scope).map(x=>x.occ),index=ordered.findIndex(o=>o.id===id),next=index+delta;if(index<0||next<0||next>=ordered.length)return;[ordered[index],ordered[next]]=[ordered[next],ordered[index]];commit(()=>ordered.forEach((o,i)=>o.sortOrder=i),'Task order updated.');}
function dropReorderOccurrence(sourceId,targetId){if(!sourceId||!targetId||sourceId===targetId)return;const source=occById(sourceId),target=occById(targetId),sourceTask=taskById(source?.taskId),targetTask=taskById(target?.taskId);if(!source||!target||!sourceTask||!targetTask||source.date!==target.date||sourceTask.scope!==targetTask.scope)return;const ordered=occurrencesOn(source.date).filter(x=>x.task.scope===sourceTask.scope).map(x=>x.occ);const from=ordered.findIndex(o=>o.id===sourceId),to=ordered.findIndex(o=>o.id===targetId);if(from<0||to<0)return;const [moved]=ordered.splice(from,1);ordered.splice(to,0,moved);commit(()=>ordered.forEach((o,i)=>o.sortOrder=i),'Task order updated.');}
function moveGoalTask(id,delta){const task=taskById(id);if(!task||task.scope==='personal')return;const items=tasksForGoal(task.goalId),index=items.findIndex(t=>t.id===id),next=index+delta;if(next<0||next>=items.length)return;[items[index],items[next]]=[items[next],items[index]];commit(()=>items.forEach((t,i)=>t.sortOrder=i),'Goal task order updated.');}
function dropReorderGoalTask(sourceId,targetId){if(!sourceId||!targetId||sourceId===targetId)return;const source=taskById(sourceId),target=taskById(targetId);if(!source||!target||source.scope==='personal'||source.goalId!==target.goalId)return;const items=tasksForGoal(source.goalId),from=items.findIndex(t=>t.id===sourceId),to=items.findIndex(t=>t.id===targetId);if(from<0||to<0)return;const [moved]=items.splice(from,1);items.splice(to,0,moved);commit(()=>items.forEach((t,i)=>t.sortOrder=i),'Goal task order updated.');}
function eventAction(e){const b=e.target.closest('[data-action]');if(!b)return;const {action,id}=b.dataset,fromGoalSection=!!b.closest('.goal-card');if(action==='move-occ-up')reorderOccurrence(id,-1);else if(action==='move-occ-down')reorderOccurrence(id,1);else if(action==='move-goal-up')moveGoalTask(id,-1);else if(action==='move-goal-down')moveGoalTask(id,1);else if(action==='open-task-goal')openGoalForTask(id);else if(action==='toggle-occ')toggleOccurrence(id);else if(action==='edit-task')editTask(id,fromGoalSection);else if(action==='delete-task')deleteTask(id,fromGoalSection);else if(action==='edit-goal')editGoal(id);else if(action==='delete-goal')deleteGoal(id);else if(action==='edit-project')editProject(id);else if(action==='delete-project')deleteProject(id);else if(action==='select-project'){selectedProjectId=id;renderProjects();}else if(action==='add-project-goal')openGoalEditor(id);else if(action==='add-goal-task')openTaskEditor(today(),id);}
function streakStats(){const active=new Set(data.occurrences.filter(o=>o.done).map(o=>o.date));let current=0,start=active.has(today())?today():active.has(shiftDate(today(),-1))?shiftDate(today(),-1):'';if(start){let d=start;while(active.has(d)){current++;d=shiftDate(d,-1);}}let best=0,run=0,dates=[...active].sort();let prev='';for(const date of dates){if(prev&&shiftDate(prev,1)===date)run++;else run=1;best=Math.max(best,run);prev=date;}return{current,best};}
function currentTimerElapsed(){const base=Math.max(0,+timer.elapsedSeconds||0);return Math.min(timer.duration,base+(timer.running&&timer.startedAt?Math.max(0,(Date.now()-timer.startedAt)/1000):0));}
function saveTimerState(){try{localStorage.setItem('zeno.focus.timer',JSON.stringify({duration:timer.duration,elapsedSeconds:currentTimerElapsed(),running:timer.running,startedAt:timer.running?timer.startedAt:null,startDate:timer.startDate||today(),taskId:timer.taskId||'',sessionId:timer.sessionId||''}));}catch(e){console.warn('Could not save timer state',e);}}
function clearTimerState(){try{localStorage.removeItem('zeno.focus.timer');}catch{}}
function updateFocusCounters(){const todaySeconds=totalFocusSeconds(today()),weekStart=shiftDate(today(),-6);let weekSeconds=0,allSeconds=0;for(let i=0;i<30;i++){const d=shiftDate(today(),-i),sec=totalFocusSeconds(d);allSeconds+=sec;if(d>=weekStart)weekSeconds+=sec;}const pending=timer.sessionId&&!data.focusSessions.some(s=>s.sessionId===timer.sessionId)&&currentTimerElapsed()>=5?1:0;$('focusToday').textContent=formatFocusSeconds(todaySeconds);$('focusWeek').textContent=formatFocusSeconds(weekSeconds);$('focusTotal').textContent=data.focusSessions.length+pending;$('focusAll').textContent=formatFocusSeconds(allSeconds+data.focusSessions.filter(s=>s.date<shiftDate(today(),-29)).reduce((n,s)=>n+focusSessionSeconds(s),0));}
function updateTimerDisplay(){const elapsed=currentTimerElapsed(),left=Math.max(0,timer.duration-elapsed);timer.left=left;const whole=Math.ceil(left),h=Math.floor(whole/3600),m=Math.floor((whole%3600)/60),sec=whole%60;const display=h?`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(Math.floor(whole/60)).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;$('timerTime').textContent=display;$('timerRing').style.setProperty('--timer-p',`${100*elapsed/timer.duration}%`);$('timerStart').textContent=timer.running?'Pause':elapsed>0&&elapsed<timer.duration?'Resume':elapsed>=timer.duration?'Start again':'Start focus';$('timerMode').textContent=timer.running?'FOCUS SESSION':elapsed>0&&elapsed<timer.duration?'SESSION PAUSED':elapsed>=timer.duration?'SESSION COMPLETE':'FOCUS SESSION';$('timerElapsed').textContent=`${formatFocusSeconds(elapsed)} focused`;$('timerFinish').disabled=elapsed<5;const homeTime=$('homeTimerTime'),homeRing=$('homeTimerRing'),homeMode=$('homeTimerMode'),homeElapsed=$('homeTimerElapsed'),homeAction=$('homeTimerAction');if(homeTime)homeTime.textContent=display;if(homeRing)homeRing.style.setProperty('--timer-p',`${100*elapsed/timer.duration}%`);if(homeMode)homeMode.textContent=timer.running?'IN SESSION':elapsed>0&&elapsed<timer.duration?'PAUSED':elapsed>=timer.duration?'COMPLETE':'READY';if(homeElapsed)homeElapsed.textContent=`${formatFocusSeconds(elapsed)} focused in this session`;if(homeAction)homeAction.textContent=timer.running?'Pause focus':elapsed>0&&elapsed<timer.duration?'Resume focus':elapsed>=timer.duration?'Start again':'Start focus';if($('focusToday'))updateFocusCounters();}
function timerTick(){if(!timer.running){updateTimerDisplay();return;}if(currentTimerElapsed()>=timer.duration){timer.elapsedSeconds=timer.duration;timer.running=false;timer.startedAt=null;clearInterval(timer.interval);finishTimer(true);return;}updateTimerDisplay();}
function startTimer(){if(timer.running){timer.elapsedSeconds=currentTimerElapsed();timer.running=false;timer.startedAt=null;clearInterval(timer.interval);saveTimerState();updateTimerDisplay();return;}if(currentTimerElapsed()>=timer.duration){timer.elapsedSeconds=0;timer.sessionId='';timer.taskId='';}if(!timer.sessionId){timer.sessionId=uid();timer.startDate=today();timer.taskId=$('focusTask').value||'';}timer.startedAt=Date.now();timer.running=true;saveTimerState();updateTimerDisplay();clearInterval(timer.interval);timer.interval=setInterval(timerTick,500);}
async function recordFocus(seconds){if(seconds<=0)return true;const sessionId=timer.sessionId||uid();if(data.focusSessions.some(s=>s.sessionId===sessionId))return true;const taskId=timer.taskId||'',date=timer.startDate||today();return await commit(()=>data.focusSessions.push({id:uid(),sessionId,date,seconds:Math.round(seconds),minutes:Math.round(seconds)/60,taskId,mode:'Focus',updatedAt:new Date().toISOString()}),'Focus time added to your daily total.');}
async function finishTimer(automatic=false){if(timer.finalizing)return;timer.finalizing=true;clearInterval(timer.interval);const seconds=Math.floor(automatic?timer.duration:currentTimerElapsed()),undoBefore=undoSnapshot;timer.running=false;timer.startedAt=null;if(seconds>=5){const saved=await recordFocus(seconds);if(!saved){timer.elapsedSeconds=seconds;saveTimerState();timer.finalizing=false;updateTimerDisplay();toast('Focus time could not be saved. Your session is paused; try Finish & save again.');return;}toast(automatic?'Focus session complete.':'Focus session saved.',undoSnapshot!==undoBefore);}else{toast('Session was too short to record.');}timer.sessionId='';timer.taskId='';timer.startDate=today();timer.elapsedSeconds=automatic?timer.duration:0;clearTimerState();timer.finalizing=false;updateTimerDisplay();renderFocus();}
function resetTimer(){const elapsed=currentTimerElapsed();undoSnapshot=null;clearTimeout(undoTimer);undoTimerState=timer.sessionId&&elapsed>0?{duration:timer.duration,elapsedSeconds:elapsed,running:timer.running,sessionId:timer.sessionId,taskId:timer.taskId,startDate:timer.startDate}:null;clearInterval(timer.interval);timer.running=false;timer.startedAt=null;timer.elapsedSeconds=0;timer.sessionId='';timer.taskId='';timer.startDate=today();timer.left=timer.duration;clearTimerState();updateTimerDisplay();toast('Timer reset.',!!undoTimerState);}
function setTimerPreset(minutes){if(timer.running){toast('Pause the timer before changing its duration.');return;}if(currentTimerElapsed()>=5&&currentTimerElapsed()<timer.duration){toast('Finish & save or reset the current session before changing its duration.');return;}timer.duration=clamp(minutes,1,720)*60;timer.elapsedSeconds=0;timer.sessionId='';timer.taskId='';timer.startDate=today();clearTimerState();$('customHours').value=String(Math.floor(minutes/60));$('customMinutes').value=String(minutes%60);document.querySelectorAll('[data-minutes]').forEach(b=>b.classList.toggle('active',Number(b.dataset.minutes)===minutes));updateTimerDisplay();}
function setCustomTimer(){if(timer.running){toast('Pause the timer before changing its duration.');return;}if(currentTimerElapsed()>=5&&currentTimerElapsed()<timer.duration){toast('Finish & save or reset the current session before changing its duration.');return;}const enteredHours=Math.max(0,parseInt($('customHours').value||'0',10)||0),enteredMinutes=Math.max(0,parseInt($('customMinutes').value||'0',10)||0),rawTotal=enteredHours*60+enteredMinutes;if(rawTotal<1){toast('Choose a duration of at least 1 minute.');return;}const total=clamp(rawTotal,1,720),hours=Math.floor(total/60),minutes=total%60;$('customHours').value=String(hours);$('customMinutes').value=String(minutes);timer.duration=total*60;timer.elapsedSeconds=0;timer.sessionId='';timer.taskId='';timer.startDate=today();clearTimerState();document.querySelectorAll('[data-minutes]').forEach(b=>b.classList.remove('active'));updateTimerDisplay();toast(total<rawTotal?'Custom focus capped at 12 hours.':`Custom focus set to ${total} minutes.`);}
function restoreTimerState(){let saved=null;try{saved=JSON.parse(localStorage.getItem('zeno.focus.timer')||'null');}catch{}if(!saved||!Number.isFinite(+saved.duration))return;timer.duration=clamp(+saved.duration,60,43200);timer.elapsedSeconds=clamp(+saved.elapsedSeconds||0,0,timer.duration);timer.running=!!saved.running&&!!saved.startedAt;timer.startedAt=timer.running?+saved.startedAt:null;timer.startDate=validDate(saved.startDate)?saved.startDate:today();timer.taskId=String(saved.taskId||'');timer.sessionId=String(saved.sessionId||'');if(timer.running){if(currentTimerElapsed()>=timer.duration){timer.elapsedSeconds=timer.duration;timer.running=false;timer.startedAt=null;finishTimer(true);}else timer.interval=setInterval(timerTick,500);}updateTimerDisplay();}
function exportBackup(){const payload={...data,version:6,exportedAt:new Date().toISOString()};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`zeno-backup-${today()}.json`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);toast('Zeno backup downloaded.');}
function importBackup(file){if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const parsed=JSON.parse(reader.result);if(![5,6].includes(parsed.version))throw new Error('Unsupported backup version');const restored=cleanState(parsed);askConfirm('Restore this backup and replace the current Zeno data?',async()=>{data=restored;await persist();selectedProjectId='';render();toast('Backup restored.');});}catch(e){console.error(e);toast('This is not a supported Zeno backup.');}finally{$('restoreInput').value='';}};reader.onerror=()=>toast('Could not read backup.');reader.readAsText(file);}
function wireZeno(){
 $('taskScope').addEventListener('change',updateTaskScopeFields);
 function setCustomFocus(){return setCustomTimer();}
 $('setCustomFocus').addEventListener('click',setCustomFocus);
 $('timerFinish').addEventListener('click',()=>finishTimer(false));
 document.querySelectorAll('[data-metric]').forEach(b=>b.addEventListener('click',()=>{insightMetric=b.dataset.metric;renderInsights();}));
 document.addEventListener('dragstart',e=>{const goalRow=e.target.closest('.goal-task-row[draggable="true"]');if(goalRow){draggedGoalTaskId=goalRow.dataset.goalTaskId||'';goalRow.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedGoalTaskId);return;}const row=e.target.closest('.task-row[draggable="true"]');if(!row)return;draggedOccurrenceId=row.dataset.occurrenceId||'';if(!draggedOccurrenceId)return;row.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedOccurrenceId);});
 document.addEventListener('dragover',e=>{const goalRow=e.target.closest('.goal-task-row[draggable="true"]');const row=e.target.closest('.task-row[draggable="true"]');if((goalRow&&draggedGoalTaskId)||(row&&draggedOccurrenceId))e.preventDefault();});
 document.addEventListener('drop',e=>{const goalRow=e.target.closest('.goal-task-row[draggable="true"]');if(goalRow&&draggedGoalTaskId){e.preventDefault();dropReorderGoalTask(draggedGoalTaskId,goalRow.dataset.goalTaskId);draggedGoalTaskId='';return;}const row=e.target.closest('.task-row[draggable="true"]');if(!row||!draggedOccurrenceId)return;e.preventDefault();dropReorderOccurrence(draggedOccurrenceId,row.dataset.occurrenceId);draggedOccurrenceId='';});
 document.addEventListener('dragend',()=>{draggedOccurrenceId='';draggedGoalTaskId='';document.querySelectorAll('.dragging').forEach(x=>x.classList.remove('dragging'));});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')timerTick();});window.addEventListener('focus',timerTick);
}

/* ZENO NEXT-ROUND ENHANCEMENTS: daily command centre, focus records, progress pacing, insights ranges and recovery. */
let backupRefreshTimer=null;
const baseUpdateTaskScopeFields=updateTaskScopeFields;
updateTaskScopeFields=function(){
  baseUpdateTaskScopeFields();
  const isGoal=$('taskScope').value==='goal';
  $('taskWeightWrap')?.classList.toggle('hidden',!isGoal);
};
const baseOpenTaskEditor=openTaskEditor;
openTaskEditor=function(date=today(),goalId='',task=null){
  baseOpenTaskEditor(date,goalId,task);
  if($('taskWeight'))$('taskWeight').value=String(task?.weight||1);
  $('taskWeightWrap')?.classList.toggle('hidden',$('taskScope').value!=='goal');
};

/* Weighted goal progress: daily occurrences are weighted by the importance of their task. */
goalProgress=function(goal){
  const tasks=tasksForGoal(goal.id),byId=new Map(tasks.map(t=>[t.id,t]));
  let total=0,done=0;
  for(const occ of data.occurrences){const task=byId.get(occ.taskId);if(!task)continue;const weight=clamp(+task.weight||1,1,10);total+=weight;if(occ.done)done+=weight;}
  return total?Math.round(done/total*100):0;
};
goalCounts=function(goal){
  const ids=new Set(tasksForGoal(goal.id).map(t=>t.id)),occ=data.occurrences.filter(o=>ids.has(o.taskId));
  return {done:occ.filter(o=>o.done).length,total:occ.length,weightedDone:occ.filter(o=>o.done).reduce((n,o)=>n+(+taskById(o.taskId)?.weight||1),0),weightedTotal:occ.reduce((n,o)=>n+(+taskById(o.taskId)?.weight||1),0)};
};
function goalPace(goal){
  const pct=goalProgress(goal),counts=goalCounts(goal),start=parseDate(goal.startDate),end=parseDate(goal.deadline),now=parseDate(today());
  const span=Math.max(1,(end-start)/86400000),elapsed=(now-start)/86400000,expected=Math.round(clamp(elapsed/span*100,0,100));
  let status='On track';
  if(pct>=100)status='Completed';
  else if(!counts.total)status='Add tasks';
  else if(today()<goal.startDate)status='Not started';
  else if(today()>goal.deadline)status='Overdue';
  else if(pct>=expected+10)status='Ahead';
  else if(pct+10<expected)status='Behind';
  return {expected,status};
}
goalMarkup=function(g){
  const count=goalCounts(g),pct=goalProgress(g),tasks=tasksForGoal(g.id),pace=goalPace(g);
  return `<article class="goal-card" data-goal-id="${esc(g.id)}"><div class="project-top"><div><h3>${esc(g.title)}</h3><p>${esc(g.description||'A meaningful step within this project.')}</p></div><div class="goal-actions"><button class="tool-btn" data-action="edit-goal" data-id="${esc(g.id)}" title="Edit goal">✎</button><button class="tool-btn delete" data-action="delete-goal" data-id="${esc(g.id)}" title="Delete goal">×</button></div></div><div class="progress-row"><span>${count.done} / ${count.total} SCHEDULED ACTIONS</span><strong>${pct}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><div class="pace-line"><span class="pace-badge">${esc(pace.status)}</span><span>Actual ${pct}% · Expected ${pace.expected}%</span><span>${count.weightedTotal?`Weighted work ${count.weightedDone.toFixed(0)} / ${count.weightedTotal.toFixed(0)}`:'Add tasks to begin progress tracking'}</span></div><div class="project-meta"><span>${esc(dateLabel(g.startDate,{month:'short',day:'numeric'}))} — ${esc(dateLabel(g.deadline,{month:'short',day:'numeric',year:'numeric'}))}</span><span>PROJECT WEIGHT ${g.weight}</span></div><div class="goal-tasks"><div class="goal-tasks-head"><b>Tasks under this goal</b><div class="goal-task-add-actions"><button class="btn small" data-action="add-goal-task" data-id="${esc(g.id)}">＋ Add goal task</button></div></div><div class="task-list">${tasks.length?tasks.map((t,i)=>goalTaskMarkup(t,i,tasks.length)).join(''):empty('No tasks yet','Add the recurring actions that will move this goal forward.')}</div></div></article>`;
};
goalTaskMarkup=function(task,index,total){
  const occ=occurrencesForTask(task.id),completed=occ.filter(o=>o.done).length;
  return `<div class="goal-task-row" draggable="true" data-goal-task-id="${esc(task.id)}" data-goal-id="${esc(task.goalId)}"><span class="drag-grip" title="Drag to reorder">⠿</span><button class="task-order" data-action="move-goal-up" data-id="${esc(task.id)}" aria-label="Move goal task up" ${index===0?'disabled':''}>↑</button><div class="task-main"><div class="task-name">${esc(task.title)} ${task.pinned?'★':''}</div><div class="task-meta"><span>${esc(task.repeat==='weekly'?`WEEKLY · ${(task.weekdays||[]).map(day=>['SUN','MON','TUE','WED','THU','FRI','SAT'][day]).filter(Boolean).join(', ')||'SELECT DAYS'} · THROUGH ${dateLabel(shiftDate(task.startDate,Math.max(0,Number(task.durationDays||1)-1)),{month:'short',day:'numeric'})}`:task.repeat==='daily'?`DAILY · THROUGH ${dateLabel(shiftDate(task.startDate,Math.max(0,Number(task.durationDays||1)-1)),{month:'short',day:'numeric'})}`:`ONE-TIME · ${dateLabel(task.startDate)}`)}</span><span>· ${completed}/${occ.length} COMPLETE</span><span>· WEIGHT ${task.weight||1}</span></div></div><div class="task-tools"><button class="task-order" data-action="move-goal-down" data-id="${esc(task.id)}" aria-label="Move goal task down" ${index===total-1?'disabled':''}>↓</button><button class="task-pin ${task.pinned?'pinned':''}" data-action="toggle-pin-task" data-id="${esc(task.id)}" title="${task.pinned?'Unpin task':'Pin task'}">${task.pinned?'★':'☆'}</button><button class="tool-btn" data-action="edit-task" data-id="${esc(task.id)}" title="Edit goal task">✎</button><button class="tool-btn delete" data-action="delete-task" data-id="${esc(task.id)}" title="Delete goal task">×</button></div></div>`;
};
taskMarkup=function(x){
  const {occ,task,goal}=x,personal=task.scope==='personal';
  const manager=personal?`<button class="tool-btn" data-action="edit-task" data-id="${esc(task.id)}" title="Edit personal task" aria-label="Edit ${esc(task.title)}">✎</button><button class="tool-btn delete" data-action="delete-task" data-id="${esc(task.id)}" title="Delete personal task" aria-label="Delete ${esc(task.title)}">×</button>`:`<button class="btn small task-manage" data-action="open-task-goal" data-id="${esc(task.id)}">Manage goal ↗</button>`;
  return `<div class="task-row ${occ.done?'done':''}" draggable="true" data-occurrence-id="${esc(occ.id)}" data-date="${esc(occ.date)}"><span class="drag-grip" aria-hidden="true" title="Drag to reorder">⠿</span><button class="task-order" data-action="move-occ-up" data-id="${esc(occ.id)}" aria-label="Move task up">↑</button><button class="task-check ${occ.done?'checked':''}" data-action="toggle-occ" aria-pressed="${occ.done?'true':'false'}" data-id="${esc(occ.id)}" aria-label="${occ.done?'Mark incomplete':'Mark complete'}"><span>${occ.done?'✓':''}</span></button><div class="task-main"><div class="task-name">${esc(task.title)}</div><div class="task-meta"><span class="task-type-pill">${personal?'PERSONAL · DAY TASK':'GOAL TASK'}</span>${goal?`<span>${esc(goal.title)}</span>`:''}<span class="task-priority-label">${esc(task.priority||'medium')}</span>${task.estimate?`<span>· ${task.estimate} MIN</span>`:''}</div></div><div class="task-tools"><button class="task-order" data-action="move-occ-down" data-id="${esc(occ.id)}" aria-label="Move task down">↓</button><button class="task-pin ${task.pinned?'pinned':''}" data-action="toggle-pin-task" data-id="${esc(task.id)}" title="${task.pinned?'Unpin task':'Pin task'}">${task.pinned?'★':'☆'}</button>${manager}</div></div>`;
};

/* Undo last successful local mutation; snapshot is held only for a short undo window. */
commit=async function(mutator,message='',afterRender=render){
  const execute=async()=>{
    const before=cloneData(data);
    try{
      await mutator();
      if(message&&Array.isArray(data.activity)){
        const type=activityTypeForMessage(message);
        data.activity.push({id:uid(),type,title:String(message).slice(0,180),detail:'',createdAt:new Date().toISOString(),entityId:''});
        if(data.activity.length>500)data.activity=data.activity.slice(-500);
      }
      stampDiff(before,data);data=cleanState(data);
    }
    catch(e){console.error('Zeno mutation failed',e);data=before;render();toast('That change could not be applied.');return false;}
    const snapshot=cloneData(data);
    if(!await persist(snapshot)){data=before;render();return false;}
    if(afterRender){try{afterRender();}catch(e){console.error('Post-save render failed',e);toast('Saved successfully, but this view needs refreshing.');}}
    if(message){undoSnapshot=before;undoTimerState=null;toast(message,true);}
    return true;
  };
  const pending=commitQueue.then(execute,execute);
  commitQueue=pending.then(()=>undefined,()=>undefined);
  return pending;
};
toast=function(msg,canUndo=false){
  const el=$('toast'),text=$('toastText'),button=$('toastUndo');
  if(text)text.textContent=msg;else el.textContent=msg;
  if(button)button.classList.toggle('hidden',!canUndo||(!undoSnapshot&&!undoTimerState));
  el.classList.add('show');clearTimeout(toastTimer);clearTimeout(undoTimer);
  toastTimer=setTimeout(()=>el.classList.remove('show'),canUndo?6500:2800);
  if(canUndo)undoTimer=setTimeout(()=>{undoSnapshot=null;button?.classList.add('hidden');},6500);
};
async function undoLastChange(){if(undoTimerState){const saved=undoTimerState;undoTimerState=null;clearTimeout(undoTimer);clearInterval(timer.interval);timer.duration=saved.duration;timer.elapsedSeconds=saved.elapsedSeconds;timer.left=Math.max(0,timer.duration-timer.elapsedSeconds);timer.sessionId=saved.sessionId;timer.taskId=saved.taskId;timer.startDate=saved.startDate;timer.running=saved.running;timer.startedAt=saved.running?Date.now():null;if(timer.running)timer.interval=setInterval(timerTick,500);saveTimerState();updateTimerDisplay();toast('Timer reset undone.');return;}if(!undoSnapshot)return;const restore=cloneData(undoSnapshot);undoSnapshot=null;clearTimeout(undoTimer);const ok=await commit(()=>{data=cleanState(restore);},'');if(ok)toast('Last change undone.');else toast('Undo could not be saved. Your current data is unchanged.');}

function renderDailyPriorities(){
  const host=$('dailyPriorityList');if(!host)return;
  const pending=dayStats(today()).list.filter(x=>!x.occ.done).sort((a,b)=>Number(!!b.task.pinned)-Number(!!a.task.pinned)||({high:0,medium:1,low:2}[a.task.priority]??1)-({high:0,medium:1,low:2}[b.task.priority]??1)||a.task.title.localeCompare(b.task.title)).slice(0,3);
  host.innerHTML=pending.length?pending.map((x,i)=>`<div class="priority-item"><span class="priority-rank">${i+1}</span><div class="priority-main"><strong>${esc(x.task.title)}</strong><small>${x.task.scope==='personal'?'Personal task':`Goal · ${esc(x.goal?.title||'Goal')}`} · ${esc(x.task.priority||'medium')} priority</small></div><button class="priority-star" data-action="toggle-pin-task" data-id="${esc(x.task.id)}" aria-label="${x.task.pinned?'Unpin':'Pin'} ${esc(x.task.title)}">${x.task.pinned?'★':'☆'}</button><button class="task-check" data-action="toggle-occ" data-id="${esc(x.occ.id)}" aria-pressed="false" aria-label="Complete ${esc(x.task.title)}"><svg class="task-check-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3.2 8.2 3 3.1 6.8-7"/></svg></button></div>`).join(''):empty('Your priorities are clear.','Add a task or enjoy the space you have created.');
}
function renderUpcoming(){
  const host=$('homeUpcomingList');if(!host)return;const list=[];
  for(let i=1;i<=7;i++){const date=shiftDate(today(),i);for(const x of occurrencesOn(date)){if(!x.occ.done)list.push({...x,date});}}
  list.sort((a,b)=>a.date.localeCompare(b.date)||({high:0,medium:1,low:2}[a.task.priority]??1)-({high:0,medium:1,low:2}[b.task.priority]??1));
  host.innerHTML=list.length?list.slice(0,5).map(x=>`<button class="upcoming-item" data-action="open-date" data-date="${x.date}"><div class="upcoming-main"><strong>${esc(x.task.title)}</strong><small>${x.task.scope==='personal'?'Personal task':`Goal · ${esc(x.goal?.title||'Goal')}`}</small></div><span class="upcoming-date">${esc(dateLabel(x.date,{weekday:'short',month:'short',day:'numeric'}))}</span></button>`).join(''):empty('No upcoming tasks.','Your next seven days are clear.');
}
function renderFocusTarget(){
  const target=clamp(+data.settings.dailyFocusTargetMinutes||180,15,720),actual=totalFocusSeconds(today()),pct=Math.min(100,Math.round(actual/(target*60)*100)),label=formatFocusSeconds(actual);
  if($('focusDailyTarget')&&document.activeElement!==$('focusDailyTarget'))$('focusDailyTarget').value=String(target);
  if($('focusTargetPercent'))$('focusTargetPercent').textContent=`${pct}%`;
  if($('focusTargetCaption'))$('focusTargetCaption').textContent=`${label} focused of ${formatFocusSeconds(target*60)} target`;
  if($('focusTargetValue'))$('focusTargetValue').textContent=`${label} / ${formatFocusSeconds(target*60)}`;
  if($('focusTargetBar'))$('focusTargetBar').style.width=`${pct}%`;
  if($('homeFocusTargetValue'))$('homeFocusTargetValue').textContent=`${label} / ${formatFocusSeconds(target*60)}`;
  if($('homeFocusTargetBar'))$('homeFocusTargetBar').style.width=`${pct}%`;
}
function renderCommandCentre(){
  renderDailyPriorities();renderUpcoming();renderFocusTarget();
  const last=data.settings.lastBackupAt,reminder=$('homeBackupReminder');if(reminder){if(!last)reminder.textContent='No backup exported yet';else{const stamp=Date.parse(last),age=Number.isFinite(stamp)?Math.max(0,Math.floor((Date.now()-stamp)/86400000)):null;reminder.textContent=age===null?'Backup date unavailable':age>=7?`Backup reminder · last export ${age} days ago`:`Backup saved ${age===0?'today':`${age} days ago`}`;}}
}
async function quickCapture(e){e.preventDefault();const input=$('quickCaptureTitle'),title=input.value.trim();if(!title)return;const date=today(),priority=$('quickCapturePriority').value,now=new Date().toISOString();const task={id:uid(),title,scope:'personal',goalId:'',startDate:date,repeat:'once',durationDays:1,priority,estimate:0,weight:1,pinned:false,notes:'',sortOrder:occurrencesOn(date).length,createdAt:now,updatedAt:now};const occ={id:uid(),taskId:task.id,date,done:false,completedAt:null,sortOrder:task.sortOrder,updatedAt:now};const ok=await commit(()=>{data.tasks.push(task);data.occurrences.push(occ);},'Personal task added to today.');if(ok){input.value='';input.focus();}}

function renderReviewModal(){
  const pending=dayStats(today()).list.filter(x=>!x.occ.done),personal=pending.filter(x=>x.task.scope==='personal'),goals=pending.filter(x=>x.task.scope!=='personal');
  $('reviewPersonalList').innerHTML=personal.length?personal.map(x=>`<label class="review-item"><input type="checkbox" data-review-occ="${esc(x.occ.id)}" checked><span>${esc(x.task.title)}</span><small>${esc(x.task.priority)}</small></label>`).join(''):'<div class="empty">No unfinished personal tasks to move.</div>';
  $('reviewGoalList').innerHTML=goals.length?goals.map(x=>`<div class="review-item"><span>${esc(x.task.title)}</span><small>Still scheduled · manage inside ${esc(x.goal?.title||'its Goal')}</small></div>`).join(''):'<div class="small-text">No unfinished Goal commitments today.</div>';
  $('reviewRescheduleBtn').disabled=!personal.length;
}
function openEndOfDayReview(){renderReviewModal();openModal('reviewModal');}
async function rescheduleSelectedPersonal(){
  const ids=[...document.querySelectorAll('[data-review-occ]:checked')].map(x=>x.dataset.reviewOcc),tomorrow=shiftDate(today(),1);if(!ids.length){toast('Select at least one personal task to move.');return;}
  const selected=ids.map(occById).filter(o=>o&&taskById(o.taskId)?.scope==='personal');
  const movingIds=new Set(selected.map(o=>o.id)),baseOrder=occurrencesOn(tomorrow).filter(x=>!movingIds.has(x.occ.id)).length;const ok=await commit(()=>selected.forEach((o,index)=>{const t=taskById(o.taskId);o.date=tomorrow;o.sortOrder=baseOrder+index;t.startDate=tomorrow;t.updatedAt=new Date().toISOString();}),`${selected.length} personal task(s) moved to tomorrow.`);
  if(ok){closeModal('reviewModal');selectedDate=tomorrow;viewMonth=new Date(parseDate(tomorrow).getFullYear(),parseDate(tomorrow).getMonth(),1);render();}
}
async function togglePinTask(id){const task=taskById(id);if(!task)return;await commit(()=>{task.pinned=!task.pinned;},task.pinned?'Task unpinned.':'Task pinned to your priorities.');}
async function movePersonalToTomorrow(id){const occ=occById(id),task=taskById(occ?.taskId);if(!occ||task?.scope!=='personal')return toast('Only personal day tasks can be moved this way.');const date=shiftDate(occ.date,1),nextOrder=occurrencesOn(date).filter(x=>x.occ.id!==occ.id).length;await commit(()=>{occ.date=date;occ.sortOrder=nextOrder;task.startDate=date;},'Personal task moved to tomorrow.');}

function renderFocusSessionHistory(){
  const host=$('focusSessionHistory');if(!host)return;const sessions=data.focusSessions.slice().sort((a,b)=>b.date.localeCompare(a.date)||(b.updatedAt||'').localeCompare(a.updatedAt||'')).slice(0,10);
  host.innerHTML=sessions.length?sessions.map(s=>`<div class="focus-session-row"><div class="focus-session-main"><strong>${esc(formatFocusSeconds(focusSessionSeconds(s)))} · ${esc(s.mode||'Focus')}</strong><small>${esc(dateLabel(s.date,{weekday:'short',month:'short',day:'numeric',year:'numeric'}))}${taskById(s.taskId)?` · ${esc(taskById(s.taskId).title)}`:''}</small></div><div class="focus-session-actions"><button class="tool-btn" data-action="edit-focus-session" data-id="${esc(s.id)}" title="Correct session">✎</button><button class="tool-btn delete" data-action="delete-focus-session" data-id="${esc(s.id)}" title="Delete session">×</button></div></div>`).join(''):empty('No sessions recorded yet.','Completed and manually added focus sessions will appear here.');
}
function openFocusSessionEditor(id){const s=data.focusSessions.find(x=>x.id===id);if(!s)return;$('focusEditId').value=s.id;$('focusEditDate').value=s.date;$('focusEditMinutes').value=String(Math.max(1,Math.round(focusSessionSeconds(s)/60)));openModal('focusSessionModal');}
async function saveFocusSessionEdit(e){e.preventDefault();const s=data.focusSessions.find(x=>x.id===$('focusEditId').value),date=$('focusEditDate').value,minutes=clamp(+$('focusEditMinutes').value||0,1,720);if(!s||!validDate(date)||date>today()){toast('Choose a valid date up to today.');return;}const ok=await commit(()=>{s.date=date;s.seconds=minutes*60;s.minutes=minutes;s.updatedAt=new Date().toISOString();},'Focus record corrected.');if(ok){closeModal('focusSessionModal');renderFocus();if(currentView==='insights')renderInsights();}}
async function addManualFocus(e){e.preventDefault();const date=$('manualFocusDate').value,minutes=clamp(+$('manualFocusMinutes').value||0,1,720);if(!validDate(date)||date>today()){toast('Choose a valid date up to today.');return;}const now=new Date().toISOString(),sessionId=uid(),taskId=$('focusTask').value||'';const record={id:uid(),sessionId,date,seconds:minutes*60,minutes,taskId,mode:'Manual entry',updatedAt:now};const ok=await commit(()=>data.focusSessions.push(record),`Added ${formatFocusSeconds(minutes*60)} to focus history.`);if(ok){$('manualFocusMinutes').value='30';renderFocus();}}
async function saveFocusTarget(){const minutes=clamp(+$('focusDailyTarget').value||180,15,720);const ok=await commit(()=>{data.settings.dailyFocusTargetMinutes=minutes;},`Daily focus target set to ${formatFocusSeconds(minutes*60)}.`);if(ok){$('focusDailyTarget').value=String(minutes);renderFocusTarget();}}

/* Responsive Insights charts: correct range lengths and prevent crowded date labels. */
function chartTickIndexes(count){
  const width=$('insightChart')?.clientWidth||window.innerWidth||900;
  const maxTicks=width<380?3:width<560?4:5;
  const step=Math.max(1,Math.ceil((count-1)/Math.max(1,maxTicks-1)));
  const ticks=new Set();for(let i=0;i<count;i+=step)ticks.add(i);if(count>0)ticks.add(count-1);return ticks;
}
function chartDateLabel(date,count){return dateLabel(date,{day:'numeric',month:count>7?'short':undefined});}
chartData=function(metric=insightMetric,range=insightRange){const arr=[];for(let i=range-1;i>=0;i--){const date=shiftDate(today(),-i),s=dayStats(date),focus=totalFocusSeconds(date);arr.push({date,pct:s.pct,done:s.done,total:s.total,focusSeconds:focus,value:metric==='focus'?focus/60:s.done});}return arr;};
renderHistogram=function(arr,metric=insightMetric){const w=900,h=260,pad={l:58,r:20,t:18,b:42},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b,step=cw/Math.max(1,arr.length),bw=Math.max(2,step*.64),maxRaw=Math.max(1,...arr.map(x=>x.value)),max=Math.max(4,Math.ceil(maxRaw/4)*4),ticks=chartTickIndexes(arr.length);let out='';for(let i=0;i<=4;i++){const v=max*i/4,y=pad.t+ch-(v/max)*ch;out+=`<line class="chart-gridline" x1="${pad.l}" y1="${y}" x2="${w-pad.r}" y2="${y}"/><text class="chart-axis" x="${pad.l-10}" y="${y+4}" text-anchor="end">${chartAxisLabel(v,metric)}</text>`;}arr.forEach((a,i)=>{const x=pad.l+i*step+(step-bw)/2,bh=ch*a.value/max,y=pad.t+ch-bh;out+=`<rect class="chart-bar-bg" x="${x}" y="${pad.t}" width="${bw}" height="${ch}" rx="3"/><rect class="chart-bar" x="${x}" y="${y}" width="${bw}" height="${bh}" rx="3"><title>${a.date}: ${metric==='focus'?formatFocusSeconds(a.focusSeconds):`${a.done} of ${a.total} tasks`}</title></rect>`;if(ticks.has(i))out+=`<text class="chart-axis" x="${x+bw/2}" y="${h-8}" text-anchor="${i===0?"start":i===arr.length-1?"end":"middle"}"><title>${a.date}</title>${chartDateLabel(a.date,arr.length)}</text>`;});return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily ${metric==='focus'?'focus time':'tasks completed'} histogram">${out}</svg>`;};
async function exportInsightsCsv(){const tasks=chartData('tasks'),focus=chartData('focus'),rows=[['Date','Tasks completed','Tasks scheduled','Task completion percent','Focus seconds','Focus time']];tasks.forEach((t,i)=>rows.push([t.date,t.done,t.total,t.total?Math.round(t.done/t.total*100):0,focus[i].focusSeconds,formatFocusSeconds(focus[i].focusSeconds)]));const csv=rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',')).join('\r\n'),blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`zeno-insights-${insightRange}d-${today()}.csv`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);toast('Insights CSV exported.');}

exportBackup=async function(){
  const stamp=new Date().toISOString();
  const saved=await commit(()=>{data.settings.lastBackupAt=stamp;},'',()=>{});
  if(!saved)toast('Backup timestamp could not be saved; exporting the current workspace anyway.');
  const payload={...cloneData(data),version:8,exportedAt:new Date().toISOString()};try{payload.activeTimer=JSON.parse(localStorage.getItem('zeno.focus.timer')||'null');}catch{payload.activeTimer=null;}
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`zeno-backup-${today()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);renderCommandCentre();toast('Zeno backup downloaded. Keep it somewhere safe.');
};
importBackup=function(file){
  if(!file)return;const reader=new FileReader();reader.onload=()=>{try{
    const parsed=JSON.parse(reader.result);if(![5,6,7,8].includes(parsed.version)||!Array.isArray(parsed.projects)||!Array.isArray(parsed.goals)||!Array.isArray(parsed.tasks))throw new Error('Unsupported or incomplete backup file');
    const restored=cleanState(parsed),personal=restored.tasks.filter(t=>t.scope==='personal').length,goalTasks=restored.tasks.length-personal;
    const message=`Backup preview: ${restored.projects.length} projects, ${restored.goals.length} goals, ${restored.tasks.length} tasks (${personal} personal, ${goalTasks} Goal tasks), ${restored.occurrences.length} scheduled records and ${restored.focusSessions.length} focus sessions. This will replace the current workspace. A safety copy of your current data will be downloaded before restoring.`;
    askConfirm(message,async()=>{const current={...data,version:8,savedBeforeRestoreAt:new Date().toISOString()};try{current.activeTimer=JSON.parse(localStorage.getItem('zeno.focus.timer')||'null');}catch{current.activeTimer=null;}const safetyBlob=new Blob([JSON.stringify(current,null,2)],{type:'application/json'}),safetyUrl=URL.createObjectURL(safetyBlob),safetyLink=document.createElement('a');safetyLink.href=safetyUrl;safetyLink.download=`zeno-pre-restore-${today()}.json`;document.body.appendChild(safetyLink);safetyLink.click();safetyLink.remove();setTimeout(()=>URL.revokeObjectURL(safetyUrl),1500);try{localStorage.setItem('zeno.pre-restore-backup',JSON.stringify(current));}catch(e){console.warn('Could not write pre-restore snapshot',e);}const restoredOk=await commit(()=>{data=restored;selectedProjectId='';},'');if(!restoredOk){toast('Restore failed. Existing workspace remains active.');return;}clearInterval(timer.interval);timer.interval=null;timer.running=false;timer.startedAt=null;timer.elapsedSeconds=0;timer.sessionId='';timer.taskId='';if(parsed.activeTimer){try{localStorage.setItem('zeno.focus.timer',JSON.stringify(parsed.activeTimer));}catch{}}else{try{localStorage.removeItem('zeno.focus.timer');}catch{}}restoreTimerState();render();toast('Backup restored successfully.');});
  }catch(e){console.error(e);toast('This backup is not valid or is not supported.');}finally{$('restoreInput').value='';}};reader.onerror=()=>toast('Could not read backup.');reader.readAsText(file);
};

const coreRenderStreakFlame=renderStreakFlame;
renderStreakFlame=function(days){
  const host=$('streakFlame');if(!host)return;if(days<=0){host.className='streak-flame zero';host.style.width='0px';host.style.height='0px';host.innerHTML='';host.setAttribute('aria-label','No active streak');return;}
  const size=days===1?13:days<4?17:days<7?23:days<14?30:days<30?38:days<60?48:58,height=Math.round(size*1.35);host.className='streak-flame';host.style.width=size+'px';host.style.height=height+'px';host.style.setProperty('--flame-level',String(Math.min(1,days/60)));host.setAttribute('aria-label',`${days} day streak flame`);
  host.innerHTML=`<svg viewBox="0 0 64 86" role="img" aria-hidden="true"><path class="flame-outer" d="M33 3C38 17 29 23 34 34C38 27 39 20 38 15C52 29 61 43 57 59C54 76 42 84 29 82C14 80 5 67 7 52C8 40 15 30 23 20C21 34 25 39 29 41C28 27 30 14 33 3Z" fill="#fff"/><path class="flame-mid" d="M33 29C37 41 48 43 47 57C46 68 39 76 30 75C21 74 15 66 17 56C18 48 23 43 27 38C28 48 33 50 35 52C36 44 33 37 33 29Z" fill="#999"/><path class="flame-core" d="M32 51C38 56 39 62 35 68C32 72 26 70 25 65C24 60 28 56 32 51Z" fill="#fff"/><path class="flame-spark" d="M49 17C53 11 51 7 48 4M15 28C12 23 13 19 16 16" fill="none" stroke="#ddd" stroke-width="2" stroke-linecap="round"/></svg>`;
};

const coreRenderFocusCounters=updateFocusCounters;
updateFocusCounters=function(){coreRenderFocusCounters();renderFocusTarget();};
const coreRenderFocus=renderFocus;
renderFocus=function(){coreRenderFocus();if($('manualFocusDate')&&!$('manualFocusDate').value)$('manualFocusDate').value=today();renderFocusTarget();renderFocusSessionHistory();};
const coreRenderPlanner=renderPlanner;
renderPlanner=function(){
  coreRenderPlanner();const s=dayStats(selectedDate),query=($('plannerSearch')?.value||'').trim().toLowerCase(),scope=$('plannerScopeFilter')?.value||'all',priority=$('plannerPriorityFilter')?.value||'all';
  const filtered=s.list.filter(x=>(!query||x.task.title.toLowerCase().includes(query)||String(x.goal?.title||'').toLowerCase().includes(query))&&(scope==='all'||x.task.scope===scope)&&(priority==='all'||x.task.priority===priority));
  $('selectedTasks').innerHTML=filtered.length?filtered.map(taskMarkup).join(''):empty(s.list.length?'No tasks match these filters.':'No task scheduled.','Add a personal task here and it will also appear on the home screen.');
  $('selectedTaskCount').textContent=`${filtered.length}${filtered.length!==s.total?` / ${s.total}`:''} TASK${filtered.length===1?'':'S'}`;
};
const coreRenderHome=renderHome;
renderHome=function(){coreRenderHome();renderCommandCentre();};

const coreEventAction=eventAction;
eventAction=function(e){
  const b=e.target.closest('[data-action]');if(!b){coreEventAction(e);return;}
  const {action,id}=b.dataset;
  if(action==='toggle-pin-task'){togglePinTask(id);return;}
  if(action==='edit-focus-session'){openFocusSessionEditor(id);return;}
  if(action==='delete-focus-session'){const s=data.focusSessions.find(x=>x.id===id);if(s)askConfirm(`Delete the ${formatFocusSeconds(focusSessionSeconds(s))} focus record from ${dateLabel(s.date)}?`,()=>commit(()=>{data.focusSessions=data.focusSessions.filter(x=>x.id!==id);},'Focus record deleted.'));return;}
  if(action==='open-date'){selectedDate=b.dataset.date||today();const d=parseDate(selectedDate);viewMonth=new Date(d.getFullYear(),d.getMonth(),1);setView('planner');return;}
  if(action==='reschedule-tomorrow'){movePersonalToTomorrow(id);return;}
  
  coreEventAction(e);
};

function wireEnhancements(){
  $('quickCaptureForm').addEventListener('submit',quickCapture);
  $('endDayReviewBtn').addEventListener('click',openEndOfDayReview);
  $('reviewRescheduleBtn').addEventListener('click',rescheduleSelectedPersonal);
  ['plannerSearch','plannerScopeFilter','plannerPriorityFilter'].forEach(id=>$(id).addEventListener(id==='plannerSearch'?'input':'change',renderPlanner));
  $('clearPlannerFilters').addEventListener('click',()=>{$('plannerSearch').value='';$('plannerScopeFilter').value='all';$('plannerScopeFilter').dispatchEvent(new Event('change',{bubbles:true}));$('plannerPriorityFilter').value='all';$('plannerPriorityFilter').dispatchEvent(new Event('change',{bubbles:true}));renderPlanner();});
  $('saveFocusTarget').addEventListener('click',saveFocusTarget);
  $('manualFocusForm').addEventListener('submit',addManualFocus);
  $('focusSessionForm').addEventListener('submit',saveFocusSessionEdit);
  $('toastUndo').addEventListener('click',undoLastChange);
  $('exportInsightsCsv').addEventListener('click',exportInsightsCsv);
  // Range buttons are wired once by the release state handler above.
}




/* INTERNATIONAL PROFILE FOUNDATION: auto-detect by default; users may override with an IANA time zone. */
function refreshTimezoneGreeting(){
  const zone=appTimeZone(),hour=hourInZone(new Date(),zone);
  const greeting=hour<5?'Good night.':hour<12?'Good morning.':hour<17?'Good afternoon.':hour<21?'Good evening.':'Good night.';
  if($('greeting'))$('greeting').textContent=greeting;
  if($('greetingSub'))$('greetingSub').textContent='Quiet focus. Meaningful progress.';
  if($('topDate')){$('topDate').textContent=dateLabel(today(),{weekday:'short',month:'short',day:'numeric',year:'numeric'});$('topDate').title=`Time zone: ${zone}`;}
}
const earlierRenderHomeForTimezone=renderHome;
renderHome=function(){earlierRenderHomeForTimezone();refreshTimezoneGreeting();};
const earlierInitialiseForTimezone=initialise;
initialise=async function(){await earlierInitialiseForTimezone();selectedDate=today();const d=parseDate(selectedDate);viewMonth=new Date(d.getFullYear(),d.getMonth(),1);render();refreshTimezoneGreeting();};
let lastZoneDate=today();
setInterval(()=>{const nowDate=today();if(nowDate!==lastZoneDate){const wasFollowingToday=selectedDate===lastZoneDate;lastZoneDate=nowDate;if(wasFollowingToday){selectedDate=nowDate;const d=parseDate(nowDate);viewMonth=new Date(d.getFullYear(),d.getMonth(),1);}render();}else if(currentView==='home'){refreshTimezoneGreeting();}},60000);


/* Stable single-workspace snapshot store; all records remain in the existing user workspace. */
let zenoWorkspaceRecordId='main';
readSnapshot=function(){return dbStore.readSnapshot(db,zenoWorkspaceRecordId);};
writeSnapshot=function(value){return dbStore.writeSnapshot(db,value,zenoWorkspaceRecordId);};


// A weekly repeat is bounded by the same start/end window as a daily repeat.
const baseCleanRepeat=cleanState;
cleanState=function(raw){const cleaned=baseCleanRepeat(raw);for(const task of cleaned.tasks){if(task.repeat==='weekly'){task.weekdays=Array.isArray(task.weekdays)?[...new Set(task.weekdays.map(Number).filter(x=>Number.isInteger(x)&&x>=0&&x<=6))].sort((a,b)=>a-b):[1,2,3,4,5];if(!task.weekdays.length)task.weekdays=[1,2,3,4,5];}else task.weekdays=Array.isArray(task.weekdays)?task.weekdays:[];}return cleaned;};
function selectedWeekdays(){return Array.from(document.querySelectorAll('#taskWeekdays input:checked')).map(x=>Number(x.value)).filter(x=>Number.isInteger(x)&&x>=0&&x<=6);}
function setSelectedWeekdays(days){const set=new Set((Array.isArray(days)?days:[1,2,3,4,5]).map(Number));document.querySelectorAll('#taskWeekdays input').forEach(x=>x.checked=set.has(Number(x.value)));}

const baseOpenTaskEditorRelease=openTaskEditor;
const baseRepeatFieldsRelease=updateRepeatFields;
openTaskEditor=function(date=today(),goalId='',task=null){
  baseOpenTaskEditorRelease(date,goalId,task);
  const goal=goalById(goalId||task?.goalId);
  const start=task?.startDate||$('taskStart').value||date||today();
  const weekly=task?.repeat==='weekly';
  if(!task&&goal&&validDate(goal.startDate)&&start<goal.startDate)$('taskStart').value=goal.startDate;
  setSelectedWeekdays(task?.weekdays||[1,2,3,4,5]);
  if(goal&&validDate(goal.deadline))$('taskDeadline').value=goal.deadline;
  $('taskWeekdaysWrap')?.classList.toggle('hidden',!weekly);
  updateRepeatFields('repeat');
};
updateRepeatFields=function(source='repeat'){
  baseRepeatFieldsRelease(source);
  const isGoal=$('taskScope').value==='goal';
  const repeat=$('taskRepeat').value;
  const daily=isGoal&&repeat==='daily';
  const weekly=isGoal&&repeat==='weekly';
  const recurring=daily||weekly;
  const goal=goalById($('taskGoalId').value);
  const startKey=$('taskStart').value||today();
  $('taskDurationWrap').classList.add('hidden');
  $('taskDeadlineWrap').classList.add('hidden');
  $('taskWeekdaysWrap')?.classList.toggle('hidden',!weekly);
  if(goal&&validDate(goal.deadline)){
    $('taskDeadline').value=goal.deadline;
    const effectiveStart=validDate(goal.startDate)&&startKey<goal.startDate?goal.startDate:startKey;
    if(validDate(effectiveStart)&&goal.deadline>=effectiveStart){
      const span=Math.floor((parseDate(goal.deadline)-parseDate(effectiveStart))/86400000)+1;
      $('taskDuration').value=String(span);
      if(recurring){
        const label=weekly?'Weekly':'Daily';
        const days=weekly?selectedWeekdays().map(day=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]).join(', '):'Every day';
        $('taskRepeatSummary').textContent=label+' schedule: '+days+'. Starts '+dateLabel(effectiveStart,{month:'short',day:'numeric',year:'numeric'})+' and automatically continues through the goal target date, '+dateLabel(goal.deadline,{month:'short',day:'numeric',year:'numeric'})+'.';
      }else{
        $('taskRepeatSummary').textContent='One-time task. It appears only on its scheduled date.';
      }
    }else{
      $('taskRepeatSummary').textContent='This goal has no remaining schedule window. Adjust the goal dates before adding a repeating task.';
    }
  }else{
    $('taskRepeatSummary').textContent='Choose a goal with a target date to configure a repeating goal task.';
  }
};
saveTask=async function(e){
  e.preventDefault();
  const scope=$('taskScope').value;
  const title=$('taskTitle').value.trim();
  const goalId=scope==='goal'?$('taskGoalId').value:'';
  let startDate=$('taskStart').value;
  const repeat=scope==='goal'?$('taskRepeat').value:'once';
  const taskId=$('taskId').value;
  const old=taskById(taskId);
  const previousStartDate=old?.startDate||'';
  if(!title||!validDate(startDate)){toast('Enter a task name and a valid date.');return;}
  const goal=scope==='goal'?goalById(goalId):null;
  if(scope==='goal'&&!goal){toast('Choose the project goal this task belongs to.');return;}
  if(old&&old.scope!==scope){toast('Task type cannot be changed after creation.');return;}
  const weekdays=repeat==='weekly'?selectedWeekdays():[];
  if(repeat==='weekly'&&!weekdays.length){toast('Select at least one weekday for this weekly task.');return;}
  let duration=1;
  let endDate=startDate;
  if(scope==='goal'){
    if(startDate<goal.startDate||startDate>goal.deadline){
      toast('Choose a scheduled date inside the parent goal timeline.');
      return;
    }
    if(['daily','weekly'].includes(repeat)){
      const resolved=ZenoTaskSchedule.resolveGoalSchedule({
        goalStartDate:goal.startDate,
        goalEndDate:goal.deadline,
        taskStartDate:startDate,
        taskEndDate:$('taskDeadline').value,
        repeat,
        weekdays
      });
      if(!resolved){
        toast('This repeating schedule must fit within the goal dates and be no longer than 730 days.');
        return;
      }
      startDate=resolved.startDate;
      endDate=resolved.endDate;
      duration=resolved.scheduledDays;
      const remainingStart=startDate<today()?today():startDate;
      if(repeat==='weekly'&&!ZenoTaskSchedule.buildScheduleDates({startDate:remainingStart,endDate,repeat,weekdays}).length){
        toast('None of the selected weekdays remain before this goal ends. Choose different weekdays or update the goal dates.');
        return;
      }
    }
  }
  const payload={
    title,scope,goalId,startDate,repeat,weekdays,durationDays:duration,
    priority:$('taskPriority').value,
    estimate:clamp(+$('taskEstimate').value||0,0,1440),
    weight:scope==='goal'?clamp(+$('taskWeight').value||1,1,10):1,
    pinned:old?!!old.pinned:false,
    notes:$('taskNotes').value.trim()
  };
  if(old){
    const ok=await commit(()=>{
      Object.assign(old,payload);
      if(scope==='personal'){
        const occurrence=data.occurrences.find(o=>o.taskId===old.id);
        if(occurrence&&occurrence.date!==startDate){
          occurrence.date=startDate;
          occurrence.sortOrder=occurrencesOn(startDate).filter(x=>x.occ.id!==occurrence.id).length;
        }
      }else{
        const current=data.occurrences.filter(o=>o.taskId===old.id);
        const plan=ZenoTaskSchedule.planGoalTaskEdit(current,{startDate,endDate,repeat,weekdays,today:today()});
        data.occurrences=data.occurrences.filter(o=>o.taskId!==old.id);
        if(repeat==='once'&&current.length){
          const pending=current.find(o=>!o.done);
          if(pending&&startDate!==previousStartDate){
            pending.date=startDate;
            pending.sortOrder=data.occurrences.filter(o=>o.date===startDate).length;
          }
        }
        data.occurrences.push(...plan.preserved);
        for(const date of plan.scheduledDates){
          data.occurrences.push({id:uid(),taskId:old.id,date,done:false,completedAt:null,sortOrder:data.occurrences.filter(o=>o.date===date).length,updatedAt:new Date().toISOString()});
        }
      }
    },'Task updated.');
    if(ok){closeModal('taskModal');render();}
    return;
  }
  const newTask={
    id:uid(),...payload,
    sortOrder:scope==='goal'?tasksForGoal(goalId).length:data.tasks.filter(t=>t.scope==='personal').length,
    createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()
  };
  const occurrences=addOccurrences(newTask);
  if(scope==='goal'&&repeat==='weekly'&&!occurrences.length){
    toast('No selected weekdays fall within this goal timeline.');
    return;
  }
  const message=scope==='goal'
    ?repeat==='daily'?'Daily goal task scheduled through the goal target date.'
      :repeat==='weekly'?'Weekly goal task scheduled through the goal target date.'
      :'One-time goal task added.'
    :'Personal task added for this day.';
  const ok=await commit(()=>{data.tasks.push(newTask);data.occurrences.push(...occurrences);},message);
  if(ok){closeModal('taskModal');render();}
};

// Consistent active states and labels for all Insights controls.
renderPie=function(arr,metric=insightMetric){
 if(metric==='tasks'){const total=arr.reduce((n,a)=>n+a.total,0),done=arr.reduce((n,a)=>n+a.done,0),pct=total?Math.round(done/total*100):0;if(!total)return empty('No task history yet.','Create tasks and complete them to build this chart.');return `<div class="pie-wrap"><div class="pie-ring" style="--done-angle:${pct*3.6}deg"><div class="pie-center"><strong>${pct}%</strong><span>COMPLETE</span></div></div><div class="legend-list"><div><i class="legend-dot"></i>Completed <b>${done}</b></div><div><i class="legend-dot pending"></i>Remaining <b>${Math.max(0,total-done)}</b></div><div class="small-text">${total} scheduled task occurrences in ${insightRange} days</div></div></div>`;}
 const active=arr.filter(a=>a.focusSeconds>0),total=active.reduce((n,a)=>n+a.focusSeconds,0);if(!total)return empty('No focus sessions in this range.','Complete a focus session to build this chart.');const shades=['#fff','#ddd','#bbb','#999','#777','#555','#eee','#888','#ccc','#666','#aaa','#444'];let angle=0,stops=[],legend=[];active.forEach((a,i)=>{const pct=a.focusSeconds/total*100,start=angle,end=angle+pct;stops.push(`${shades[i%shades.length]} ${start.toFixed(2)}% ${end.toFixed(2)}%`);angle=end;legend.push(`<div><i class="legend-dot" style="background:${shades[i%shades.length]}"></i>${chartDateLabel(a.date,arr.length)} <b>${formatFocusSeconds(a.focusSeconds)}</b></div>`);});return `<div class="pie-wrap"><div class="pie-ring focus-pie" style="background:conic-gradient(${stops.join(',')})"><div class="pie-center"><strong>${formatFocusSeconds(total)}</strong><span>FOCUS</span></div></div><div class="legend-list">${legend.slice(-10).join('')}<div class="small-text">Daily focus distribution · ${insightRange} days</div></div></div>`;
};
renderBezierLineChart=function(arr,metric=insightMetric){
 const w=900,h=260,pad={l:58,r:20,t:18,b:42},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b,values=arr.map(x=>Math.max(0,Number(x.value)||0)),maxRaw=Math.max(1,...values),max=Math.max(4,Math.ceil(maxRaw/4)*4),ticks=chartTickIndexes(arr.length);let out='';
 for(let i=0;i<=4;i++){const v=max*i/4,y=pad.t+ch-(v/max)*ch;out+=`<line class="chart-gridline" x1="${pad.l}" y1="${y}" x2="${w-pad.r}" y2="${y}"/><text class="chart-axis" x="${pad.l-10}" y="${y+4}" text-anchor="end">${chartAxisLabel(v,metric)}</text>`;}
 const pts=arr.map((x,i)=>({x:pad.l+(arr.length===1?cw/2:i*cw/Math.max(1,arr.length-1)),y:pad.t+ch-(Math.max(0,Number(x.value)||0)/max)*ch}));
 // Monotone cubic Hermite interpolation (Fritsch–Carlson) avoids overshoot between data points.
 if(pts.length===1)out+=`<circle class="chart-point" cx="${pts[0].x}" cy="${pts[0].y}" r="4"/>`;
 else if(pts.length>1){const dx=pts.slice(1).map((p,i)=>p.x-pts[i].x),slopes=pts.slice(1).map((p,i)=>(p.y-pts[i].y)/dx[i]),tangents=pts.map((p,i)=>i===0?slopes[0]:i===pts.length-1?slopes[slopes.length-1]:(slopes[i-1]*slopes[i]<=0?0:(slopes[i-1]+slopes[i])/2));for(let i=0;i<slopes.length;i++){const m=slopes[i];if(Math.abs(m)<1e-9){tangents[i]=0;tangents[i+1]=0;continue;}let a=tangents[i]/m,b=tangents[i+1]/m,q=a*a+b*b;if(q>9){const scale=3/Math.sqrt(q);tangents[i]=scale*a*m;tangents[i+1]=scale*b*m;}}let path=`M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],step=dx[i]/3;path+=` C ${(a.x+step).toFixed(2)} ${(a.y+tangents[i]*step).toFixed(2)} ${(b.x-step).toFixed(2)} ${(b.y-tangents[i+1]*step).toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;}out+=`<path class="chart-line chart-line-smooth" d="${path}"/>`;}
 pts.forEach((p,i)=>{const a=arr[i];out+=`<circle class="chart-point" cx="${p.x}" cy="${p.y}" r="${arr.length>45?2.5:3.8}"><title>${a.date}: ${metric==='focus'?formatFocusSeconds(a.focusSeconds):`${a.done} completed of ${a.total}`}</title></circle>`;if(ticks.has(i))out+=`<text class="chart-axis" x="${p.x}" y="${h-8}" text-anchor="${i===0?"start":i===arr.length-1?"end":"middle"}"><title>${a.date}</title>${chartDateLabel(a.date,arr.length)}</text>`;});
 return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily ${metric==='focus'?'focus time':'tasks completed'} smooth line graph">${out}</svg>`;
};
renderLineChart=renderBezierLineChart;
renderInsights=function(){
 insightRange=[7,30,90].includes(Number(insightRange))?Number(insightRange):30;const tasks=chartData('tasks',insightRange),focus=chartData('focus',insightRange),arr=insightMetric==='focus'?focus:tasks,total=tasks.reduce((n,a)=>n+a.total,0),done=tasks.reduce((n,a)=>n+a.done,0),focus30=Array.from({length:30},(_,i)=>totalFocusSeconds(shiftDate(today(),-i))).reduce((n,v)=>n+v,0);
 $('insightRate').textContent=`${total?Math.round(done/total*100):0}%`;$('insightDone').textContent=String(done);$('insightFocus').textContent=formatFocusSeconds(focus30);$('insightGoals').textContent=String(data.goals.filter(g=>goalProgress(g)===100).length);
 document.querySelectorAll('[data-metric]').forEach(b=>b.classList.toggle('active',b.dataset.metric===insightMetric));document.querySelectorAll('[data-chart]').forEach(b=>b.classList.toggle('active',b.dataset.chart===chartMode));document.querySelectorAll('[data-range]').forEach(b=>b.classList.toggle('active',Number(b.dataset.range)===insightRange));
 const metricName=insightMetric==='focus'?'focus time':'tasks completed';$('insightChartTitle').textContent=`Daily ${metricName}`;$('insightChartHint').textContent=`${insightRange} days · ${insightMetric==='focus'?'recorded focus time':'completed task occurrences'} per day.`;$('insightRangeTag').textContent=`${insightRange} DAYS`;$('insightFocusLabel').textContent='FOCUS TIME · 30D';
 const box=$('insightChart');box.innerHTML=chartMode==='line'?renderLineChart(arr,insightMetric):chartMode==='histogram'?renderHistogram(arr,insightMetric):renderPie(arr,insightMetric);
 const body=$('insightTable');body.innerHTML='';tasks.slice().reverse().forEach(a=>{const tr=document.createElement('tr');[dateLabel(a.date,{weekday:'short',month:'short',day:'numeric'}),String(a.done),String(a.total),formatFocusSeconds(a.focusSeconds),a.total?`${a.pct}%`:'—'].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.appendChild(td);});body.appendChild(tr);});
};
// Range and metric controls are stateful; re-render always reflects the selected control.
document.querySelectorAll('[data-range]').forEach(b=>b.addEventListener('click',()=>{insightRange=Number(b.dataset.range);renderInsights();}));

// Pointer-based drag sorting supplements native HTML drag/drop on touch devices.
(function addTouchSorting(){let state=null,longPress=null,suppressClickUntil=0;const clear=()=>{clearTimeout(longPress);longPress=null;document.querySelectorAll('.touch-drag-active,.touch-drop-target').forEach(x=>x.classList.remove('touch-drag-active','touch-drop-target'));state=null;};document.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')return;const grip=e.target.closest('.drag-grip');if(!grip)return;const row=grip.closest('.task-row[draggable="true"],.goal-task-row[draggable="true"]');if(!row)return;state={row,id:row.dataset.occurrenceId||row.dataset.goalTaskId,kind:row.classList.contains('goal-task-row')?'goal':'occ',x:e.clientX,y:e.clientY,pointerId:e.pointerId,started:false};longPress=setTimeout(()=>{if(!state)return;state.started=true;state.row.classList.add('touch-drag-active');suppressClickUntil=Date.now()+700;try{grip.setPointerCapture(e.pointerId);}catch{}},260);},{passive:true});document.addEventListener('pointermove',e=>{if(!state||e.pointerId!==state.pointerId)return;if(!state.started){if(Math.hypot(e.clientX-state.x,e.clientY-state.y)>12)clear();return;}e.preventDefault();document.querySelectorAll('.touch-drop-target').forEach(x=>x.classList.remove('touch-drop-target'));const target=document.elementFromPoint(e.clientX,e.clientY)?.closest(state.kind==='goal'?'.goal-task-row[draggable="true"]':'.task-row[draggable="true"]');if(target&&target!==state.row){target.classList.add('touch-drop-target');state.target=target;}else state.target=null;},{passive:false});document.addEventListener('pointerup',e=>{if(!state||e.pointerId!==state.pointerId)return;const current=state;if(current.started&&current.target){if(current.kind==='goal')dropReorderGoalTask(current.id,current.target.dataset.goalTaskId);else dropReorderOccurrence(current.id,current.target.dataset.occurrenceId);suppressClickUntil=Date.now()+500;}clear();});document.addEventListener('pointercancel',clear);document.addEventListener('click',e=>{if(Date.now()<suppressClickUntil){e.preventDefault();e.stopPropagation();}},true);})();

// Make the dropdown behaviour explicit: this is a native select, so its popup scrolling is owned by iOS/Android/desktop.
const focusSelect=$('focusTask');if(focusSelect){focusSelect.title='Choose a linked task. The option list is controlled by your browser or device.';}

// Locale-aware calendar week headers and start offsets.
function calendarWeekStart(){const choice=data?.settings?.weekStart??'auto';if(choice!=='auto'&&[0,1,6].includes(Number(choice)))return Number(choice);try{const info=new Intl.Locale(appLocale()).weekInfo;if(info?.firstDay)return info.firstDay%7;}catch{}return 0;}
function calendarWeekLabels(){const start=calendarWeekStart();return Array.from({length:7},(_,i)=>{const d=new Date(2024,0,7+((start+i)%7),12);return new Intl.DateTimeFormat(appLocale(),{weekday:'narrow'}).format(d);});}
// Install prompt and service worker registration are handled by install-gate.js.

/* ==================== ZENO V1.0 UNIFIED WORKSPACE ====================
   Notes, Activity Timeline, Journey, Weekly Review and universal search.
   All new records live in the existing IndexedDB workspace snapshot. */
let selectedNoteId='';
let activeNoteFilter='all';
function createNewNote(){selectedNoteId='';const title=$('noteTitle'),body=$('noteBody');if(title)title.value='';if(body)body.value='';if($('noteProject'))$('noteProject').value='';if($('noteGoal'))$('noteGoal').value='';if($('noteEditorEyebrow'))$('noteEditorEyebrow').textContent='NEW ENTRY';if($('noteEditorDate'))$('noteEditorDate').textContent=dateLabel(today(),{weekday:'long',month:'long',day:'numeric',year:'numeric'});$('notePinBtn')?.classList.add('hidden');$('deleteNoteBtn')?.classList.add('hidden');$('noteSaveState').textContent='Unsaved draft';$('noteTitle')?.focus();document.querySelectorAll('.note-list-item').forEach(x=>x.classList.remove('active'));}
function renderNotes(){
 const listHost=$('notesList');if(!listHost)return;
 const q=String($('notesSearch')?.value||'').trim().toLowerCase();
 let notes=[...data.notes].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
 if(activeNoteFilter==='pinned')notes=notes.filter(n=>n.pinned);
 if(activeNoteFilter==='recent')notes=notes.filter(n=>Date.parse(n.updatedAt)>=Date.now()-7*86400000);
 if(q)notes=notes.filter(n=>(n.title+' '+n.body+' '+n.tags.join(' ')).toLowerCase().includes(q));
 listHost.innerHTML=notes.length?notes.map(n=>`<button type="button" class="note-list-item ${selectedNoteId===n.id?'active':''}" data-note-select="${esc(n.id)}"><span class="note-list-top"><strong>${esc(n.title||'Untitled note')}</strong>${n.pinned?'<i aria-label="Pinned">✦</i>':''}</span><span class="note-list-date">${esc(dateLabel(String(n.updatedAt).slice(0,10),{month:'short',day:'numeric',year:'numeric'}))}</span><span class="note-list-excerpt">${esc((n.body||'No writing yet').replace(/\s+/g,' ').slice(0,108))}</span></button>`).join(''):empty(q?'No notes match your search.':'Your notebook is waiting.','Create a note. It will remain in your history until you delete it.');
 const count=data.notes.length;$('notesCountTag').textContent=`${count} NOTE${count===1?'':'S'}`;$('navNotesCount').textContent=count>99?'99+':String(count);
 const current=data.notes.find(n=>n.id===selectedNoteId);
 if(current){if(document.activeElement!==$('noteTitle'))$('noteTitle').value=current.title;if(document.activeElement!==$('noteBody'))$('noteBody').value=current.body;$('noteEditorEyebrow').textContent=current.pinned?'PINNED ENTRY':'SAVED ENTRY';$('noteEditorDate').textContent=`Created ${dateLabel(String(current.createdAt).slice(0,10),{month:'long',day:'numeric',year:'numeric'})} · Edited ${dateLabel(String(current.updatedAt).slice(0,10),{month:'short',day:'numeric'})}`;$('notePinBtn').classList.remove('hidden');$('notePinBtn').textContent=current.pinned?'★':'☆';$('notePinBtn').title=current.pinned?'Unpin note':'Pin note';$('deleteNoteBtn').classList.remove('hidden');$('noteSaveState').textContent=`Saved ${new Date(current.updatedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}`;}
 else if(!selectedNoteId){if(!$('noteTitle').value&&!$('noteBody').value){$('noteEditorEyebrow').textContent='NEW ENTRY';$('noteEditorDate').textContent=dateLabel(today(),{weekday:'long',month:'long',day:'numeric',year:'numeric'});$('noteSaveState').textContent='Unsaved draft';}$('notePinBtn').classList.add('hidden');$('deleteNoteBtn').classList.add('hidden');}
 const project=$('noteProject'),goal=$('noteGoal');if(project){const value=current?.projectId||project.value;project.innerHTML='<option value="">No project</option>'+data.projects.map(p=>`<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('');project.value=value;}
 if(goal){const value=current?.goalId||goal.value;goal.innerHTML='<option value="">No goal</option>'+data.goals.map(g=>`<option value="${esc(g.id)}">${esc(projectById(g.projectId)?.title||'Project')} · ${esc(g.title)}</option>`).join('');goal.value=value;}
}
async function saveNote(){
 const title=$('noteTitle').value.trim()||'Untitled note',body=$('noteBody').value.trim();if(!body){toast('Write something before saving your note.');$('noteBody').focus();return;}
 const now=new Date().toISOString(),projectId=$('noteProject').value||'',goalId=$('noteGoal').value||'';
 if(projectId&&!projectById(projectId)){toast('The selected project is no longer available.');return;}
 if(goalId&&!goalById(goalId)){toast('The selected goal is no longer available.');return;}
 const existing=data.notes.find(n=>n.id===selectedNoteId);
 if(existing){const id=existing.id;const ok=await commit(()=>{const note=data.notes.find(n=>n.id===id);if(!note)throw new Error('This note is no longer available.');Object.assign(note,{title,body,projectId,goalId,updatedAt:now});},'Note saved.');if(ok){renderNotes();renderHomePreviews();}}
 else{const note={id:uid(),title,body,projectId,goalId,pinned:false,tags:[],createdAt:now,updatedAt:now};const ok=await commit(()=>data.notes.push(note),'Note saved to your history.');if(ok){selectedNoteId=note.id;renderNotes();renderHomePreviews();}}
}
async function toggleNotePin(){const note=data.notes.find(n=>n.id===selectedNoteId);if(!note)return;const next=!note.pinned;const ok=await commit(()=>{const current=data.notes.find(n=>n.id===selectedNoteId);if(current){current.pinned=next;current.updatedAt=new Date().toISOString();}},next?'Note pinned.':'Note unpinned.');if(ok)renderNotes();}
async function deleteCurrentNote(){const note=data.notes.find(n=>n.id===selectedNoteId);if(!note)return;askConfirm(`Delete “${note.title}”? This removes it from your local Notes history and future backups.`,async()=>{const id=note.id;const ok=await commit(()=>{data.notes=data.notes.filter(n=>n.id!==id);},'Note deleted.');if(ok){selectedNoteId='';createNewNote();renderNotes();renderHomePreviews();}});}
function renderHomePreviews(){
 const insightHost=$('homeInsightsPreview');if(insightHost){const points=chartData('tasks',7);insightHost.innerHTML=renderLineChart(points,'tasks');const completed=points.reduce((sum,point)=>sum+point.done,0);if($('homeInsightsTotal'))$('homeInsightsTotal').textContent=`${completed} COMPLETED`;}
 updateTimerDisplay();
 const noteHost=$('homeNotePreview');if(noteHost){const notes=[...data.notes].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)).slice(0,2);noteHost.innerHTML=notes.length?notes.map(n=>`<button class="home-note-item" data-home-note="${esc(n.id)}"><span class="home-note-date">${esc(dateLabel(String(n.updatedAt).slice(0,10),{month:'short',day:'numeric'}))}</span><strong>${esc(n.title)}</strong><small>${esc((n.body||'').replace(/\s+/g,' ').slice(0,90))}</small></button>`).join(''):'<div class="quiet-empty">No notes yet. Capture an idea before it disappears.</div>';}
 const activityHost=$('homeActivityPreview');if(activityHost){const items=[...data.activity].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,4);activityHost.innerHTML=items.length?items.map(a=>`<div class="home-activity-item"><i class="activity-node ${esc(a.type)}"></i><span>${esc(a.title)}</span><time>${esc(dateLabel(String(a.createdAt).slice(0,10),{month:'short',day:'numeric'}))}</time></div>`).join(''):'<div class="quiet-empty">Your activity history will appear as you work.</div>';}
}
function renderJourney(){
 const projects=data.projects,goals=data.goals;const totalWeight=goals.reduce((n,g)=>n+(+g.weight||1),0),overall=totalWeight?Math.round(goals.reduce((n,g)=>n+goalProgress(g)*(+g.weight||1),0)/totalWeight):0;
 $('journeyProjectCount').textContent=String(projects.length);$('journeyGoalCount').textContent=String(goals.length);$('journeyCompletion').textContent=`${overall}%`;$('journeySummary').textContent=projects.length?`${goals.filter(g=>goalProgress(g)>=100).length} of ${goals.length} milestones completed across ${projects.length} ${projects.length===1?'destination':'destinations'}. Keep moving one deliberate step at a time.`:'Create your first project and goals to begin mapping your journey.';
 const host=$('journeyTimeline');if(!projects.length){host.innerHTML=empty('Your path begins with one project.','Create a project, add goals and your milestones will appear here.');return;}
 host.innerHTML=projects.map((p,pi)=>{const pg=goals.filter(g=>g.projectId===p.id),pct=projectProgress(p);return `<section class="journey-destination"><div class="journey-destination-head"><div class="journey-destination-index">${String(pi+1).padStart(2,'0')}</div><div class="journey-destination-copy"><div class="eyebrow">DESTINATION ${String(pi+1).padStart(2,'0')}</div><h2>${esc(p.title)}</h2><p>${esc(p.description||'A meaningful destination in your journey.')}</p></div><div class="journey-destination-progress"><strong>${pct}%</strong><span>${pg.length} MILESTONE${pg.length===1?'':'S'}</span></div></div><div class="journey-road">${pg.length?pg.map((g,gi)=>{const done=goalProgress(g)>=100;const count=goalCounts(g);return `<article class="journey-milestone ${done?'completed':''}"><div class="journey-milestone-marker">${done?'✓':String(gi+1).padStart(2,'0')}</div><div class="journey-milestone-card"><div class="journey-milestone-top"><span>${done?'MILESTONE REACHED':'NEXT MILESTONE'}</span><strong>${goalProgress(g)}%</strong></div><h3>${esc(g.title)}</h3><p>${esc(g.description||'The next meaningful step.')}</p><div class="progress-track"><div class="progress-fill" style="width:${goalProgress(g)}%"></div></div><div class="project-meta"><span>${count.done}/${count.total} actions complete</span><span>${esc(g.deadline?dateLabel(g.deadline,{month:'short',day:'numeric',year:'numeric'}):'No target date')}</span></div></div></article>`;}).join(''):'<div class="journey-no-goals">This destination is ready for its first milestone. <button class="btn small" data-go="projects">Add a goal</button></div>'}</div></section>`;}).join('');
}
function activityTypeForMessage(message){const s=String(message||'').toLowerCase();if(/note/.test(s))return'notes';if(/focus/.test(s))return'focus';if(/task|occurrence/.test(s))return'tasks';if(/project|goal/.test(s))return'projects';return'workspace';}
function renderActivity(){
 const all=[...data.activity].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)),filter=$('activityFilter')?.value||'all',items=filter==='all'?all:all.filter(a=>a.type===filter),weekStart=shiftDate(today(),-6);
 $('activityTotal').textContent=String(all.length);$('activityWeek').textContent=String(all.filter(a=>String(a.createdAt).slice(0,10)>=weekStart).length);$('activityNotes').textContent=String(data.notes.length);$('activityFocus').textContent=formatFocusSeconds(data.focusSessions.reduce((n,s)=>n+focusSessionSeconds(s),0));$('activityRangeLabel').textContent=filter==='all'?'ALL TIME':filter.toUpperCase();
 const host=$('activityList');host.innerHTML=items.length?items.map((a,i)=>`<article class="activity-entry"><div class="activity-entry-rail"><i class="activity-node ${esc(a.type)}"></i>${i<items.length-1?'<span></span>':''}</div><div class="activity-entry-copy"><div class="activity-entry-meta"><span>${esc(a.type.toUpperCase())}</span><time>${esc(new Date(a.createdAt).toLocaleString(appLocale(),{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</time></div><strong>${esc(a.title)}</strong>${a.detail?`<p>${esc(a.detail)}</p>`:''}</div></article>`).join(''):empty('No activity in this view.','As you create notes, complete tasks and work on projects, your history will build here.');
}
function renderWeeklyReview(){
 const start=shiftDate(today(),-6),tasks=data.occurrences.filter(o=>o.date>=start&&o.date<=today()),done=tasks.filter(o=>o.done),scheduled=tasks.length,pct=scheduled?Math.round(done.length/scheduled*100):0,focus=data.focusSessions.filter(s=>s.date>=start&&s.date<=today()).reduce((n,s)=>n+focusSessionSeconds(s),0),notes=data.notes.filter(n=>String(n.createdAt).slice(0,10)>=start&&String(n.createdAt).slice(0,10)<=today()).length,activeGoals=data.goals.filter(g=>g.status==='active').length;
 $('weeklyScore').textContent=`${pct}%`;$('weeklyTasksDone').textContent=String(done.length);$('weeklyFocusTime').textContent=formatFocusSeconds(focus);$('weeklyNotesCreated').textContent=String(notes);$('weeklyGoalsProgress').textContent=String(activeGoals);
 $('weeklyReviewHeadline').textContent=pct>=80?'A strong week of consistency.':pct>=45?'You kept moving forward.':'Every week gives you a new starting point.';$('weeklyReviewCopy').textContent=`${done.length} of ${scheduled} scheduled task occurrences completed between ${dateLabel(start,{month:'short',day:'numeric'})} and ${dateLabel(today(),{month:'short',day:'numeric'})}. ${formatFocusSeconds(focus)} of recorded focus and ${notes} new notes.`;
 const days=Array.from({length:7},(_,i)=>{const date=shiftDate(start,i),arr=tasks.filter(o=>o.date===date),d=arr.filter(o=>o.done).length;return{date,total:arr.length,done:d,pct:arr.length?Math.round(d/arr.length*100):0};});
 $('weeklyRhythm').innerHTML=days.map(d=>`<div class="rhythm-day"><div class="rhythm-bar-wrap"><div class="rhythm-bar" style="height:${Math.max(3,d.pct)}%" title="${d.done} of ${d.total} complete"></div></div><strong>${d.done}/${d.total}</strong><span>${esc(dateLabel(d.date,{weekday:'narrow'}))}</span></div>`).join('');
 const pending=dayStats(today()).list.filter(x=>!x.occ.done&&x.task.scope==='personal');$('weeklyCarryForward').innerHTML=pending.length?pending.map(x=>`<div class="carry-row"><span>${esc(x.task.title)}</span><span>${esc(x.task.priority)}</span></div>`).join(''):'<div class="quiet-empty">Nothing to carry forward from today.</div>';
}
function exportWeeklyReview(){
 const start=shiftDate(today(),-6),tasks=data.occurrences.filter(o=>o.date>=start&&o.date<=today()),done=tasks.filter(o=>o.done),focus=data.focusSessions.filter(s=>s.date>=start&&s.date<=today()).reduce((n,s)=>n+focusSessionSeconds(s),0),notes=data.notes.filter(n=>String(n.createdAt).slice(0,10)>=start&&String(n.createdAt).slice(0,10)<=today());
 const lines=['ZENO WEEKLY REVIEW',`${start} — ${today()}`,`Tasks completed: ${done.length}/${tasks.length}`,`Focus time: ${formatFocusSeconds(focus)}`,`Notes created: ${notes.length}`,'','RECENT NOTES',...notes.map(n=>`- ${n.title}`),'','TASKS COMPLETED',...done.map(o=>`- ${taskById(o.taskId)?.title||'Task'} · ${o.date}`)];const blob=new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`zeno-weekly-review-${today()}.txt`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);toast('Weekly review exported.');
}
function wireZenoUnified(){
 // After selecting a separate marketing domain, set this to its absolute HTTPS URL.
 const marketingLink=$('marketingSiteLink');if(marketingLink){const MARKETING_URL_OVERRIDE='';marketingLink.href=MARKETING_URL_OVERRIDE.trim()||'../index.html';}
 $('homeTimerAction')?.addEventListener('click',startTimer);$('homeFocusOpen')?.addEventListener('click',()=>setView('focus'));
 $('newNoteBtn')?.addEventListener('click',createNewNote);$('quickNoteBtn')?.addEventListener('click',()=>{setView('notes');createNewNote();});$('saveNoteBtn')?.addEventListener('click',saveNote);$('deleteNoteBtn')?.addEventListener('click',deleteCurrentNote);$('notePinBtn')?.addEventListener('click',toggleNotePin);$('notesSearch')?.addEventListener('input',renderNotes);$('activityFilter')?.addEventListener('change',renderActivity);$('exportWeeklyReview')?.addEventListener('click',exportWeeklyReview);
 document.querySelectorAll('[data-note-filter]').forEach(b=>b.addEventListener('click',()=>{activeNoteFilter=b.dataset.noteFilter;document.querySelectorAll('[data-note-filter]').forEach(x=>x.classList.toggle('active',x===b));renderNotes();}));
 document.addEventListener('click',e=>{const note=e.target.closest('[data-note-select],[data-home-note]');if(note){selectedNoteId=note.dataset.noteSelect||note.dataset.homeNote;setView('notes');return;}});
 $('noteProject')?.addEventListener('change',()=>{const projectId=$('noteProject').value;const valid=data.goals.filter(g=>!projectId||g.projectId===projectId);$('noteGoal').innerHTML='<option value="">No goal</option>'+valid.map(g=>`<option value="${esc(g.id)}">${esc(g.title)}</option>`).join('');});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='n'&&!e.shiftKey){e.preventDefault();setView('notes');createNewNote();}});
}
const renderBeforeUnified=render;
render=function(){const map={home:renderHome,projects:renderProjects,planner:renderPlanner,focus:renderFocus,insights:renderInsights,notes:renderNotes,journey:renderJourney,activity:renderActivity,review:renderWeeklyReview};(map[currentView]||renderHome)();if(currentView==='home')renderHomePreviews();if(currentView!=='notes')$('navNotesCount').textContent=data.notes.length>99?'99+':String(data.notes.length);$('topDate').textContent=dateLabel(today(),{weekday:'short',month:'short',day:'numeric',year:'numeric'});};
const renderHomeBeforeUnified=renderHome;
renderHome=function(){renderHomeBeforeUnified();renderHomePreviews();};


/* ZENO 1.2.0 — planner reliability and recurring-task form wiring. */
const unfilteredRenderPlannerV120=renderPlanner;
function renderPlannerWithFiltersV120(){
  unfilteredRenderPlannerV120();
  const plannerQueryV120=$('plannerSearch')?.value?.trim().toLocaleLowerCase()||'';
  const plannerScopeV120=$('plannerScopeFilter')?.value||'all';
  const plannerPriorityV120=$('plannerPriorityFilter')?.value||'all';
  const filtersActiveV120=!!plannerQueryV120||plannerScopeV120!=='all'||plannerPriorityV120!=='all';
  if(!filtersActiveV120)return;
  const stats=dayStats(selectedDate);
  const matches=stats.list.filter(({task,goal})=>{
    const personal=task.scope==='personal';
    if(plannerScopeV120==='personal'&&!personal)return false;
    if(plannerScopeV120==='goal'&&personal)return false;
    if(plannerPriorityV120!=='all'&&(task.priority||'medium')!==plannerPriorityV120)return false;
    if(plannerQueryV120){
      const project=goal?projectById(goal.projectId):null;
      const haystack=[task.title,task.notes,goal?.title,project?.title,task.priority,personal?'personal task':'goal task',task.repeat]
        .filter(Boolean).join(' ').toLocaleLowerCase();
      if(!haystack.includes(plannerQueryV120))return false;
    }
    return true;
  });
  const personal=matches.filter(x=>x.task.scope==='personal');
  const goal=matches.filter(x=>x.task.scope!=='personal');
  let markup='';
  if(personal.length)markup+='<div class="task-group"><div class="task-group-title"><b>Personal tasks</b><span>'+personal.filter(x=>x.occ.done).length+'/'+personal.length+' complete</span></div>'+personal.map(taskMarkup).join('')+'</div>';
  if(goal.length)markup+='<div class="task-group"><div class="task-group-title"><b>Goal commitments</b><span>'+goal.filter(x=>x.occ.done).length+'/'+goal.length+' complete</span></div>'+goal.map(taskMarkup).join('')+'</div>';
  $('selectedTasks').innerHTML=markup?'<div class="task-groups">'+markup+'</div>':empty('No matching tasks.','Try another search, task type or priority filter.');
  $('selectedTaskCount').textContent=matches.length+' MATCH'+(matches.length===1?'':'ES');
  $('selectedDateCaption').textContent=matches.length+' of '+stats.total+' scheduled tasks match your filters.';
}
renderPlanner=renderPlannerWithFiltersV120;

/* Earlier direct listeners retain their original function references. This
   bubbled form listener deliberately runs after them and applies the current
   weekly-aware handler for every recurrence-related field. */
$('taskForm').addEventListener('change',event=>{
  const id=event.target?.id;
  if(event.target?.closest('#taskWeekdays'))updateRepeatFields('weekdays');
  else if(id==='taskRepeat')updateRepeatFields('repeat');
  else if(id==='taskStart')updateRepeatFields('start');
  else if(id==='taskDuration')updateRepeatFields('duration');
  else if(id==='taskDeadline')updateRepeatFields('deadline');
});


/* ZENO 1.4.0 — opaque task cards, restored circle checks and bounded goal schedules. */
const updateTaskScopeFieldsV140Base=updateTaskScopeFields;
updateTaskScopeFields=function(){
  const isGoal=$('taskScope').value==='goal';
  const isEditing=!!$('taskId').value;
  $('taskScope').disabled=isEditing;
  $('taskGoalWrap').classList.toggle('hidden',!isGoal);
  $('taskRepeatWrap').classList.toggle('hidden',!isGoal);
  $('taskGoalId').required=isGoal;
  $('taskRepeat').disabled=!isGoal;
  if(!isGoal)$('taskRepeat').value='once';
  else if(!$('taskRepeat').value)$('taskRepeat').value='daily';
  updateTaskScheduleFieldsV140('init');
};
function updateTaskScheduleFieldsV140(source='init'){
  const isGoal=$('taskScope').value==='goal';
  const repeat=isGoal?$('taskRepeat').value:'once';
  const recurring=isGoal&&(repeat==='daily'||repeat==='weekly');
  const weekly=isGoal&&repeat==='weekly';
  $('taskDurationWrap').classList.toggle('hidden',!recurring);
  $('taskDeadlineWrap').classList.toggle('hidden',!recurring);
  $('taskWeekdaysWrap').classList.toggle('hidden',!weekly);
  if(!isGoal){$('taskRepeatSummary').textContent='Personal tasks appear only on their scheduled date.';return;}
  const goal=goalById($('taskGoalId').value);
  if(!goal||!validDate(goal.startDate)||!validDate(goal.deadline)){
    $('taskRepeatSummary').textContent='Choose a Project goal with a valid timeline.';
    return;
  }
  const start=$('taskStart').value||today();
  if(!validDate(start)){ $('taskRepeatSummary').textContent='Choose a valid scheduled date.';return; }
  const maxDays=Math.min(730,Math.floor((parseDate(goal.deadline)-parseDate(start))/86400000)+1);
  if(maxDays<1){
    $('taskDuration').value='1';
    $('taskDeadline').value=start;
    $('taskRepeatSummary').textContent='The scheduled date is after this goal target date. Change the date or update the goal timeline.';
    return;
  }
  $('taskDuration').max=String(maxDays);
  $('taskDeadline').min=start;
  $('taskDeadline').max=goal.deadline;
  if(!recurring){
    $('taskRepeatSummary').textContent='One-time task. It appears only on its scheduled date.';
    return;
  }
  let end='';
  if(source==='duration'){
    const requested=Math.floor(Number($('taskDuration').value)||1);
    const days=Math.max(1,Math.min(maxDays,requested));
    $('taskDuration').value=String(days);
    end=shiftDate(start,days-1);
  }else if(source==='deadline'){
    end=$('taskDeadline').value;
    if(!validDate(end)||end<start)end=start;
    if(end>goal.deadline)end=goal.deadline;
    const span=Math.floor((parseDate(end)-parseDate(start))/86400000)+1;
    if(span>730)end=shiftDate(start,729);
  }else if(source==='start'){
    const requested=Math.max(1,Math.floor(Number($('taskDuration').value)||1));
    end=shiftDate(start,Math.min(maxDays,requested)-1);
  }else if(source==='goal'||!validDate($('taskDeadline').value)||$('taskDeadline').value<start||$('taskDeadline').value>goal.deadline){
    end=goal.deadline;
    if(Math.floor((parseDate(end)-parseDate(start))/86400000)+1>730)end=shiftDate(start,729);
  }else{
    end=$('taskDeadline').value;
  }
  // Keep the selected end date inside both the goal window and 730-day limit.
  const latestAllowedEnd=shiftDate(start,maxDays-1);
  if(end>latestAllowedEnd)end=latestAllowedEnd;
  const duration=Math.floor((parseDate(end)-parseDate(start))/86400000)+1;
  $('taskDeadline').value=end;
  $('taskDuration').value=String(duration);
  const weekdayNames=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const picked=selectedWeekdays();
  const scheduleLabel=weekly
    ?'Weekly on '+(picked.length?picked.map(day=>weekdayNames[day]).join(', '):'no days selected')
    :'Daily';
  $('taskRepeatSummary').textContent=scheduleLabel+' · '+dateLabel(start,{month:'short',day:'numeric',year:'numeric'})+' through '+dateLabel(end,{month:'short',day:'numeric',year:'numeric'})+'.';
}
updateRepeatFields=updateTaskScheduleFieldsV140;
const openTaskEditorV140Base=openTaskEditor;
openTaskEditor=function(date=today(),goalId='',task=null){
  openTaskEditorV140Base(date,goalId,task);
  const goal=goalById($('taskGoalId').value||goalId||task?.goalId||'');
  const start=$('taskStart').value||date||today();
  if(task&&['daily','weekly'].includes(task.repeat)){
    $('taskDuration').value=String(Math.max(1,Math.min(730,Number(task.durationDays)||1)));
    $('taskDeadline').value=shiftDate(task.startDate,Math.max(1,Math.min(730,Number(task.durationDays)||1))-1);
  }else if(goal){
    $('taskDeadline').value=goal.deadline;
  }
  if(goal&&validDate(goal.deadline)&&start<goal.startDate&&!task)$('taskStart').value=goal.startDate;
  updateTaskScheduleFieldsV140('init');
};
function toggleOccurrenceV140(id){
  const occurrence=occById(id);
  if(!occurrence||occurrence.date>today()){
    if(occurrence)toast('You can complete this task on its scheduled date.');
    return;
  }
  const next=!occurrence.done;
  commit(()=>{
    occurrence.done=next;
    occurrence.completedAt=next?new Date().toISOString():null;
  },next?'Task completed.':'Task reopened.',()=>{
    render();
    renderCommandCentre();
  });
}
toggleOccurrence=toggleOccurrenceV140;
$('taskScope').addEventListener('change',()=>{
  updateTaskScopeFields();
  updateTaskScheduleFieldsV140('goal');
});
$('taskGoalId').addEventListener('change',()=>updateTaskScheduleFieldsV140('goal'));
$('taskStart').addEventListener('input',()=>updateTaskScheduleFieldsV140('start'));
$('taskDuration').addEventListener('input',()=>updateTaskScheduleFieldsV140('duration'));
$('taskDeadline').addEventListener('input',()=>updateTaskScheduleFieldsV140('deadline'));
$('taskRepeat').addEventListener('change',()=>updateTaskScheduleFieldsV140('repeat'));
$('taskWeekdays').addEventListener('change',()=>updateTaskScheduleFieldsV140('weekdays'));

wire();wireZeno();wireEnhancements();wireZenoUnified();applyWallpaper(currentView);initialise().then(()=>{restoreTimerState();renderCommandCentre();renderFocusTarget();renderHomePreviews();});
})();
