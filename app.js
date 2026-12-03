import {api,watch,node,time,date,platform} from './client.js';
import {stamp,safeURL,parseFeedURL,FEED_PROVIDERS,phases,phaseLabel,phaseShort} from './core.js';
const $=id=>document.getElementById(id);
let state,toastTimer,formDirty=false;
const VIEWS={overview:'Overview',connections:'Connections',settings:'Settings',help:'Help'};
const PROVIDER_STEPS={
  google:['On a computer, open Google Calendar → gear icon → Settings.','Select your calendar on the left, then Integrate calendar.','Copy “Secret address in iCal format”.'],
  outlook:['In Outlook on the web, open the gear icon → Calendar → Shared calendars.','Under Publish a calendar, choose the calendar and “Can view all details”, then Publish.','Copy the ICS link.'],
  icloud:['In Calendar on a Mac or iCloud.com, share the calendar.','Turn on Public Calendar.','Copy the link (it starts with webcal://).']
};
const compact=new URLSearchParams(location.search).has('compact');if(compact)document.body.classList.add('compact');
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,6500);}
function currentView(){const v=location.hash.slice(1);return VIEWS[v]?v:'overview';}
function route(){const view=currentView();if(compact&&view!=='overview'){openFull('#'+view);location.hash='#overview';return;}
  document.querySelectorAll('[data-view]').forEach(s=>s.hidden=s.dataset.view!==view);$('crumb').textContent=VIEWS[view];
  document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===view));}
function openFull(hash=''){chrome.tabs.create({url:chrome.runtime.getURL('index.html')+hash});}
function linkButton(label,url,cls='button'){const a=node('a',cls,label);a.href=safeURL(url);a.target='_blank';a.rel='noopener noreferrer';return a;}
function actionButton(label,fn,cls='button'){const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;}
async function run(type,extra={},button){if(button)button.disabled=true;try{state=await api(type,extra);await render();return true;}catch(e){toast(e.message);return false;}finally{if(button)button.disabled=false;}}
function addMeta(parent,text){parent.append(node('span','',text));}
function renderNext(next){const box=$('next-content');box.replaceChildren();
  if(!next){box.append(node('h2','',state.connected?'You’re all clear.':'Make room for what matters.'));box.append(node('p','',state.connected?'No upcoming meetings in your connected calendars.':'Connect Google Calendar, Outlook or iCloud for a clear schedule and reminders that get your attention.'));
    const buttons=node('div','meeting-actions');buttons.append(actionButton(state.connected?'Refresh calendars':'Connect a calendar',()=>state.connected?run('sync'):location.hash='#connections','button primary'));box.append(buttons);$('next-type').textContent='Ready when you are';$('next-reminders').textContent='Read-only access · nothing is changed in your calendar';return;}
  $('next-type').textContent=next.demo?'Test reminder':platform(next);
  box.append(node('h2','',next.title));
  const meta=node('div','meeting-meta');addMeta(meta,`◷ ${time(next.start)} – ${time(next.end)}`);addMeta(meta,`${Math.round((next.end-next.start)/60000)} minutes`);addMeta(meta,next.calendar);box.append(meta);
  const actions=node('div','meeting-actions');
  if(next.joinURL)actions.append(actionButton('Join meeting ↗',()=>run('action',{id:stamp(next),action:'join'}),'button primary'));
  if(next.htmlURL)actions.append(linkButton('View event',next.htmlURL));
  actions.append(actionButton(next.demo?'Clear test reminder':'Dismiss reminders',()=>run('action',{id:stamp(next),action:'dismiss'}),'button'));
  box.append(actions);$('next-reminders').textContent=`Reminders at ${schedule()}`;
}
function renderAgenda(events){const list=$('agenda-list');list.replaceChildren();$('agenda-count').textContent=`${events.length} meeting${events.length===1?'':'s'}`;
  if(!events.length){const empty=node('div','empty-agenda');empty.append(node('div','empty-symbol','▦'),node('strong','',state.connected?'Nothing on the horizon':'Your schedule starts here'),node('p','',state.connected?'Meetings from your connected calendars will appear here.':'Open Connections to add your calendar.'));list.append(empty);return;}
  let lastDay='';for(const e of events){const day=date(e.start);if(day!==lastDay){list.append(node('div','agenda-date',day.toUpperCase()));lastDay=day;}
    const row=node('div','agenda-item'),t=node('div','agenda-time',time(e.start));t.append(node('small','',time(e.end)));row.append(t);
    const detail=node('div','agenda-detail');detail.append(node('strong','',e.title),node('small','',e.demo?'Not a real meeting':`${platform(e)} · ${e.calendar}`));row.append(detail);
    const id=stamp(e),status=state.marks[id]?'Dismissed':state.snoozes[id]>Date.now()?'Snoozed':e.demo?'Test':e.start<Date.now()?'In progress':'Scheduled';row.append(node('span','agenda-status',status));list.append(row);
  }
}
function syncFormLimits(){const f=$('settings-form').elements,urgent=Number(f.urgent.value);for(const o of f.finalAt.options)o.disabled=Number(o.value)>=urgent;if(Number(f.finalAt.value)>=urgent)f.finalAt.value=String(urgent-1);f.finalAt.disabled=!f.final.checked;f.tone.disabled=!f.sound.checked;}
function formSettings(){const settings={};for(const el of $('settings-form').elements)if(el.name)settings[el.name]=el.type==='checkbox'?el.checked:el.name==='tone'?el.value:Number(el.value);return settings;}
function renderSettings(){if(!formDirty){const form=$('settings-form');for(const [key,value] of Object.entries(state.settings)){const input=form.elements.namedItem(key);if(input)input.type==='checkbox'?input.checked=value:input.value=value;}$('volume-value').value=state.settings.volume+'%';syncFormLimits();}}
function renderConnections(){
  // Google sign-in is offered only when this build carries an OAuth client.
  $('google-panel').hidden=!state.configured;$('help-google-signin').hidden=!state.configured;
  const box=$('calendar-options');
  // Preserve unsubmitted calendar choices during background refreshes.
  if(!box.dataset.dirty){box.replaceChildren();
    for(const c of state.googleConnected?state.calendars:[]){const label=node('label','calendar-check'),input=node('input');input.type='checkbox';input.value=c.id;input.checked=state.selectedCalendars.includes(c.id);input.addEventListener('change',()=>box.dataset.dirty='1');label.append(input,node('span','',c.summary+(c.primary?' · primary':'')));box.append(label);}}
  $('google-pill').textContent=state.googleError?'Needs attention':state.googleConnected?'Connected':'Not connected';$('google-pill').className='pill '+(state.googleError?'warning':state.googleConnected?'':'neutral');
  $('connect').hidden=state.googleConnected&&!state.googleError;$('connect').textContent=state.googleConnected?'Reconnect Google account':'Connect with Google';
  $('save-calendars').hidden=!state.googleConnected;$('disconnect-google').hidden=!state.googleConnected;$('disconnect').disabled=!state.connected;
  const feeds=$('feed-list');feeds.replaceChildren();
  if(state.googleConnected){const row=node('div','feed-item'),details=node('div');details.append(node('strong','',`Google account · ${state.selectedCalendars.length} calendar${state.selectedCalendars.length===1?'':'s'}`),node('small','',state.googleError||(state.googleLastSync?`Updated ${time(state.googleLastSync)}`:'Waiting for first update')));row.append(details);feeds.append(row);}
  for(const f of state.feeds||[]){const row=node('div','feed-item'),details=node('div');details.append(node('strong','',f.name),node('small','',`${FEED_PROVIDERS[f.provider]?.name||'Calendar link'} · ${f.error||`Updated ${time(f.lastSync)}`}`));row.append(details,actionButton('Remove',()=>removeFeed(f),'text-button danger'));feeds.append(row);}
  const total=(state.googleConnected?1:0)+(state.feeds||[]).length;$('connected-summary').textContent=total?'Read-only. Remove a calendar to stop its reminders.':'Nothing connected yet.';
}
function schedule(){return phases(state.settings).map(phaseShort).join(' · ');}
function renderProviderSteps(){const list=$('provider-steps');list.replaceChildren(...PROVIDER_STEPS[$('feed-provider').value].map(s=>node('li','',s)));}
async function render(){if(!state)return;const now=Date.now(),events=state.events.filter(e=>e.end>now).sort((a,b)=>a.start-b.start),next=events.find(e=>!state.marks[stamp(e)]),today=events.filter(e=>new Date(e.start).toDateString()===new Date(now).toDateString());
  $('today-label').textContent=date(now).toUpperCase();$('mode-pill').textContent=state.syncError?'Connection needs attention':state.connected?'● Calendar connected':'Calendar not connected';$('mode-pill').className='pill '+(!state.connected?'neutral':state.syncError?'warning':'');
  $('meeting-count').textContent=state.connected||events.length?today.length:'—';$('meeting-caption').textContent=state.connected?'Remaining in your connected calendars':events.length?'Includes a test reminder':'Connect your calendar to begin';
  const mins=next?Math.ceil((next.start-now)/60000):null;$('next-countdown').textContent=mins===null?'—':mins<=0?'Now':mins<60?`${mins} min`:`${Math.floor(mins/60)}h ${mins%60}m`;$('next-caption').textContent=next?`${time(next.start)} · ${next.demo?'Test reminder':platform(next)}`:'Your next meeting will appear here';
  const paused=state.pausedUntil>now,enabled=Object.entries(state.settings).some(([k,v])=>['notifications','window','sound','speech'].includes(k)&&v);
  $('reminder-status').replaceChildren(node('i'),document.createTextNode(paused?'Paused':!enabled?'Off':state.connected?'Active':'Ready'));
  $('reminder-caption').textContent=paused?`Resumes at ${time(state.pausedUntil)}`:!enabled?'All delivery methods are switched off':schedule();
  $('pause').textContent=paused?'Resume':'Pause';$('lead-label').textContent=`${state.settings.lead} minutes before`;$('urgent-label').textContent=phaseLabel(state.settings.urgent);$('final-step').hidden=!state.settings.final;$('final-label').textContent=phaseLabel(state.settings.finalAt);
  const sequence=document.querySelectorAll('.sequence p');sequence[0].textContent=[state.settings.notifications?'Desktop notification':'',state.settings.sound?'chime':''].filter(Boolean).join(' & ')||'First reminder is silent';sequence[1].textContent=state.settings.window?'Prominent reminder window':'Selected alert methods';sequence[2].textContent=state.settings.repeat&&state.settings.sound?'Repeat until acknowledged*':'A final reminder at the start';
  const total=state.selectedCalendars.length*(state.googleConnected?1:0)+(state.feeds||[]).length;
  $('connection-title').textContent=state.connected?`${total} calendar${total===1?'':'s'} connected`:'No calendars yet';$('connection-copy').textContent=state.connected?'Google sign-in updates every minute. Calendar links update every five minutes.':'Connect Google Calendar, Outlook or iCloud.';
  $('manage-connections').textContent=state.connected?'Manage connections':'Add a calendar';$('refresh').hidden=!state.connected;
  $('sync-status').textContent=state.lastSync?`Last successful sync ${time(state.lastSync)} · read-only`:'Read-only access · no calendar edits';
  const stale=state.connected&&state.lastSync&&now-state.lastSync>7*60000;
  const message=state.syncError||state.deliveryError||(stale?'A calendar has not refreshed for over seven minutes. Meeting details may be out of date.':'');$('message').textContent=message;$('message').hidden=!message;
  $('active-banner').hidden=!state.active.length;$('active-label').textContent=state.active.map(a=>a.event.title).join(' · ');
  renderNext(next);renderAgenda(events);renderSettings();renderConnections();route();
}
async function reload(){try{state=await api('state');await render();}catch(e){toast(e.message);}}
async function test(){const ok=await run('demo',{},$('settings-test'));if(ok)toast('Test reminder sent. Check for the window, the chime and a desktop notification.');}
async function removeFeed(f){if(!confirm(`Remove “${f.name}”? Its meetings and reminders will be removed from OnTime.`))return;if(await run('removeFeed',{id:f.id}))toast('Calendar removed.');}
$('version-label').textContent=`Version ${chrome.runtime.getManifest().version}`;
$('settings-test').onclick=test;$('connect').onclick=async()=>{await run('connect',{},$('connect'));if(state.googleError)toast(state.googleError);else if(state.googleConnected)toast('Google Calendar connected. Choose your calendars below.');};
$('refresh').onclick=()=>run('sync',{},$('refresh'));$('pause').onclick=()=>run('pause',{},$('pause'));$('expand').onclick=()=>openFull();
$('show-reminder').onclick=()=>chrome.windows.create({url:chrome.runtime.getURL('reminder.html'),type:'popup',width:650,height:630});
$('settings-form').addEventListener('input',()=>{syncFormLimits();formDirty=true;$('save-status').textContent='You have unsaved changes.';$('volume-value').value=$('settings-form').elements.volume.value+'%';});
$('settings-form').onsubmit=async e=>{e.preventDefault();const settings=formSettings();
  if(settings.tabBar&&!state.settings.tabBar){
    // Ask while the click still counts as a user gesture. Granted only for the reminder bar.
    let allowed=false;try{allowed=await chrome.permissions.request({origins:['http://*/*','https://*/*']});}catch{}
    if(!allowed){settings.tabBar=false;e.target.elements.tabBar.checked=false;toast('The reminder bar needs permission to appear on web pages. Other settings were saved.');}
  }
  const ok=await run('settings',{settings},e.submitter);if(ok){formDirty=false;renderSettings();$('save-status').textContent='Settings saved.';toast('Your reminder settings are saved.');}};
$('save-calendars').onclick=async()=>{const ids=[...$('calendar-options').querySelectorAll('input:checked')].map(i=>i.value);delete $('calendar-options').dataset.dirty;await run('calendars',{ids},$('save-calendars'));toast(ids.length?'Calendar selection saved.':'No Google calendars selected. Their reminders are off.');};
$('disconnect').onclick=async()=>{if(!confirm('Disconnect every calendar and clear all meeting data from OnTime?'))return;delete $('calendar-options').dataset.dirty;if(await run('disconnect'))toast('Disconnected. Meeting data has been cleared.');};
$('disconnect-google').onclick=async()=>{if(!confirm('Disconnect your Google account from OnTime?'))return;delete $('calendar-options').dataset.dirty;if(await run('disconnectGoogle'))toast('Google account disconnected. Calendar links stay connected.');};
async function previewSound(){const settings=formSettings();try{await api('previewSound',{settings:{tone:settings.tone,volume:settings.volume}});}catch(e){toast(e.message);}}
$('preview-sound').onclick=previewSound;$('settings-form').elements.volume.addEventListener('change',previewSound);$('settings-form').elements.tone.addEventListener('change',previewSound);
$('feed-provider').onchange=renderProviderSteps;renderProviderSteps();
$('feed-form').onsubmit=async e=>{
  e.preventDefault();
  let parsed;try{parsed=parseFeedURL($('feed-url').value);}catch(err){toast(err.message);return;}
  if(parsed.provider!==$('feed-provider').value){$('feed-provider').value=parsed.provider;renderProviderSteps();}
  try{
    // Request only the provider this link needs, while the click still counts as a user gesture.
    const allowed=await chrome.permissions.request({origins:[parsed.origin]});
    if(!allowed){toast('OnTime needs your permission to read this calendar. Add it again and choose Allow.');return;}
  }catch{toast('Chrome could not ask for permission. Reload OnTime and try again.');return;}
  const name=$('feed-name').value.trim()||FEED_PROVIDERS[parsed.provider].name;
  const ok=await run('addFeed',{name,url:parsed.url},$('add-feed'));if(ok){$('feed-url').value='';$('feed-name').value='';toast(`${name} connected.`);}
};
window.addEventListener('hashchange',route);watch(reload);await reload();setInterval(reload,30000);
