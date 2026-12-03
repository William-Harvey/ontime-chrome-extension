import {initialState,sanitiseSettings,tabBarState,dueAlerts,markAlert,nextAlarm,stamp,safeURL,deduplicate,parseFeedURL} from './core.js';
import {token,getCalendars,getEvents} from './calendar.js';
import {getFeedEvents} from './feed.js';

let queue=Promise.resolve();
function serial(fn) {const p=queue.then(fn);queue=p.catch(()=>{});return p;}
async function read() {const {state}=await chrome.storage.local.get('state');return {...initialState(),...state,settings:{...initialState().settings,...state?.settings}};}
async function save(s) {await chrome.storage.local.set({state:s});}
async function stopAudio() {
  chrome.tts.stop();
  if(await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({target:'audio',type:'stop'}).catch(()=>{});
}
async function sound(s,until=Date.now()+1500) {
  if(!s.settings.sound) return;
  if(!await chrome.offscreen.hasDocument()) await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['AUDIO_PLAYBACK'],justification:'Play the meeting reminder chime selected by the user.'});
  const result=await chrome.runtime.sendMessage({target:'audio',type:'play',sound:s.settings.tone,volume:s.settings.volume/100,until});
  if(!result?.ok) throw new Error('Audio playback unavailable');
}
async function delivery(s,fn,label) {try {await fn();}catch {s.deliveryError=`${label} could not be delivered. Use “Send a test reminder” in Settings to check.`;}}
async function openReminder() {
  const url=chrome.runtime.getURL('reminder.html');
  const windows=await chrome.windows.getAll({populate:true});
  const existing=windows.find(w=>w.tabs?.some(t=>t.url===url));
  if(existing) await chrome.windows.update(existing.id,{focused:true});
  else await chrome.windows.create({url,type:'popup',width:650,height:630,focused:true});
}
async function notify(s,a) {
  const e=a.event,mins=Math.ceil((e.start-Date.now())/60000),late=Math.floor((Date.now()-e.start)/60000);
  await chrome.notifications.create(a.nid,{type:'basic',iconUrl:'icons/128.png',title:s.settings.hideTitles?'Meeting reminder':e.title,
    message:mins>0?`Starts in ${mins} minute${mins===1?'':'s'}. Open your reminder to join or snooze.`:late>=1?`Your meeting started ${late} minute${late===1?'':'s'} ago. Open your reminder to join.`:'Your meeting is starting. Open your reminder to join or snooze.',
    requireInteraction:a.urgent,priority:a.urgent?2:0,silent:true,buttons:[{title:'Open reminder'},{title:'Snooze 2 minutes'}]});
}
async function alert(s,a,now) {
  markAlert(s,a,now);
  const previous=s.active.find(x=>x.id===a.id);
  if(previous) await chrome.notifications.clear(previous.nid);
  const active={...a,nid:`ontime-${crypto.randomUUID()}`,created:now,audioUntil:now+(a.urgent&&s.settings.repeat?120000:1500)};
  s.active=s.active.filter(x=>x.id!==a.id);s.active.push(active);
  // Commit acknowledgement keys before side effects: waking the worker cannot duplicate this phase.
  await save(s);
  if(s.settings.notifications) await delivery(s,()=>notify(s,active),'Desktop notification');
  if(a.urgent&&s.settings.window) await delivery(s,openReminder,'Reminder window');
  await delivery(s,()=>sound(s,Math.max(...s.active.map(a=>a.audioUntil))),'Sound');
  if(a.urgent&&s.settings.speech) {
    const text=s.settings.hideTitles?'Your meeting is starting soon.':`${a.event.title}. Your meeting is starting soon.`;
    chrome.tts.speak(text,{lang:chrome.i18n?.getUILanguage?.(),rate:0.95,volume:s.settings.volume/100},()=>{void chrome.runtime.lastError;});
  }
}
async function refresh(s,interactive=false,forceFeeds=false) {
  // Migrate state saved before Google and calendar-link sources were tracked separately.
  if(s.connected&&!s.googleConnected&&!s.feeds.length){s.googleConnected=true;s.googleEvents=s.events;}
  if(interactive||s.googleConnected) try {
    const t=await token(interactive);
    const calendars=await getCalendars(t);
    const selected=s.googleConnected?s.selectedCalendars.filter(id=>calendars.some(c=>c.id===id)):[(calendars.find(c=>c.primary)||calendars[0])?.id].filter(Boolean);
    const events=await getEvents(t,calendars.filter(c=>selected.includes(c.id)));
    s.calendars=calendars;s.selectedCalendars=selected;s.googleEvents=events;s.googleConnected=true;s.googleLastSync=Date.now();s.googleError='';
  } catch(e) {s.googleError=e.name==='TimeoutError'?'Google Calendar refresh timed out. Cached reminders remain available.':e.message;}
  for(const feed of s.feeds){
    if(!forceFeeds&&Date.now()-(feed.lastAttempt||0)<300000)continue;
    feed.lastAttempt=Date.now();
    try{feed.events=await getFeedEvents(feed);feed.lastSync=Date.now();feed.error='';}catch(e){feed.error=e.message;}
  }
  s.events=deduplicate([...s.feeds.flatMap(f=>f.events||[]),...s.googleEvents]);
  s.connected=s.googleConnected||s.feeds.length>0;
  s.syncError=[s.googleError,...s.feeds.filter(f=>f.error).map(f=>`${f.name}: ${f.error}`)].filter(Boolean).join(' ');
  const times=[...(s.googleConnected?[s.googleLastSync]:[]),...s.feeds.map(f=>f.lastSync||0)];
  s.lastSync=times.length?Math.min(...times):0;
    const keys=new Set(s.events.map(stamp));
    const removed=s.active.filter(a=>!keys.has(a.id));
    for(const a of removed) await chrome.notifications.clear(a.nid);
    s.active=s.active.filter(a=>keys.has(a.id));
    // Replace active details so changed titles and joining links take effect immediately.
    s.active=s.active.map(a=>({...a,event:s.events.find(e=>stamp(e)===a.id)}));
    if(removed.length) await stopAudio();
    for(const key of Object.keys(s.snoozes)) if(!keys.has(key)) delete s.snoozes[key];
    for(const [key,value] of Object.entries(s.marks)) if(value<Date.now()-8*86400000) delete s.marks[key];
  await save(s);return s;
}
async function updateBadge(s,now) {
  const next=s.events.find(e=>e.end>now&&!s.marks[stamp(e)]);
  const mins=next?Math.ceil((next.start-now)/60000):null;
  const text=s.pausedUntil>now?'Ⅱ':s.syncError?'!':mins===null?'':mins<=0?'NOW':mins<60?`${mins}m`:'';
  await chrome.action.setBadgeText({text});
  await chrome.action.setBadgeBackgroundColor({color:s.syncError?'#a1482b':mins!==null&&mins<=2?'#b44235':'#16776b'});
  await chrome.action.setTitle({title:s.syncError?'OnTime — calendar needs attention':next?`OnTime — ${s.settings.hideTitles?'Next meeting':next.title}`:'OnTime — no upcoming meetings'});
}
async function tick(s=undefined) {
  s=s||await read();const now=Date.now();
  const expired=s.active.filter(a=>a.event.end<=now||a.created+5*60000<now);
  for(const a of expired) await chrome.notifications.clear(a.nid);
  s.active=s.active.filter(a=>!expired.includes(a));
  if(s.pausedUntil>now||!s.active.some(a=>a.audioUntil>now)) await stopAudio();
  for(const a of dueAlerts(s,now)) await alert(s,a,now);
  await save(s);await updateBadge(s,now);await publishTabBar(s,now);
  await chrome.alarms.clear('next-meeting');
  const when=nextAlarm(s,now);if(when) await chrome.alarms.create('next-meeting',{when});
  return s;
}
async function acknowledge(s,id,type) {
  const item=s.active.find(a=>a.id===id)||{event:s.events.find(e=>stamp(e)===id)};
  if(!item.event) return s;
  await stopAudio();
  for(const a of s.active.filter(a=>a.id===id)) await chrome.notifications.clear(a.nid);
  s.active=s.active.filter(a=>a.id!==id);
  if(type==='snooze') s.snoozes[id]=Date.now()+120000;
  else {s.marks[id]=Date.now();delete s.snoozes[id];}
  if(type==='join') {const url=safeURL(item.event.joinURL||item.event.htmlURL);if(url) await chrome.tabs.create({url});}
  // Other simultaneous meetings retain their own alerts.
  const other=s.active.filter(a=>a.audioUntil>Date.now()).sort((a,b)=>b.audioUntil-a.audioUntil)[0];
  if(other) await delivery(s,()=>sound(s,other.audioUntil),'Sound');
  await save(s);return tick(s);
}
async function clearActive(s) {
  await stopAudio();for(const a of s.active) await chrome.notifications.clear(a.nid);s.active=[];
}
const MAX_FEEDS=10;
// Optional bar along the bottom of web pages. Its script is registered only while the setting is on
// and Chrome has granted access to all sites; it reads a minimal state object from session storage.
const ALL_SITES=['http://*/*','https://*/*'];
const BAR_SCRIPT={id:'ontime-tab-bar',js:['tabbar.js'],matches:ALL_SITES,runAt:'document_idle',persistAcrossSessions:true};
let lastBar;
async function publishTabBar(s,now) {
  if(!chrome.storage.session)return;
  const bar=tabBarState(s,now),text=JSON.stringify(bar);
  if(text===lastBar)return;lastBar=text;
  await chrome.storage.session.set({ontimeBar:bar});
}
async function syncTabBar(s) {
  if(!chrome.scripting)return;
  const allowed=s.settings.tabBar&&await chrome.permissions.contains({origins:ALL_SITES});
  if(s.settings.tabBar&&!allowed)s.settings.tabBar=false;
  const registered=(await chrome.scripting.getRegisteredContentScripts({ids:[BAR_SCRIPT.id]})).length>0;
  if(allowed&&!registered){
    await chrome.scripting.registerContentScripts([BAR_SCRIPT]);
    // Registered scripts reach new page loads only, so add the bar to tabs that are already open.
    for(const tab of await chrome.tabs.query({url:ALL_SITES}))await chrome.scripting.executeScript({target:{tabId:tab.id},files:['tabbar.js']}).catch(()=>{});
  }
  if(!allowed&&registered)await chrome.scripting.unregisterContentScripts({ids:[BAR_SCRIPT.id]});
}
function feedOrigin(f){try{return parseFeedURL(f.url).origin;}catch{return '';}}
// Give back site access that no remaining calendar link needs.
async function releaseOrigins(removed,remaining) {
  if(!chrome.permissions)return;
  const keep=new Set(remaining.map(feedOrigin));
  const origins=[...new Set(removed.map(feedOrigin))].filter(o=>o&&!keep.has(o));
  if(origins.length)await chrome.permissions.remove({origins}).catch(()=>{});
}
async function handle(m) {
  let s=await read();
  switch(m.type) {
    case 'state': return {...s,configured:!!chrome.runtime.getManifest().oauth2?.client_id,extensionId:chrome.runtime.id};
    case 'connect': s=await refresh(s,true);break;
    case 'sync': if(s.connected) s=await refresh(s,false,true);break;
    case 'settings': s.settings=sanitiseSettings(m.settings||{});await stopAudio();await syncTabBar(s);break;
    case 'calendars': {
      const ids=Array.isArray(m.ids)?m.ids:[];s.selectedCalendars=ids.filter(id=>s.calendars.some(c=>c.id===id));
      await clearActive(s);s.googleEvents=s.googleEvents.filter(e=>s.selectedCalendars.includes(e.calendarId));
      await save(s);if(s.connected) s=await refresh(s);break;
    }
    case 'addFeed': {
      const {url,provider,origin}=parseFeedURL(m.url);
      if(s.feeds.some(f=>f.url===url))throw new Error('That calendar is already connected.');
      if(s.feeds.length>=MAX_FEEDS)throw new Error(`You can connect up to ${MAX_FEEDS} calendar links. Remove one first.`);
      if(chrome.permissions&&!await chrome.permissions.contains({origins:[origin]}))throw new Error('Chrome did not allow OnTime to read this calendar. Add it again and choose Allow.');
      const feed={id:`feed-${crypto.randomUUID()}`,provider,name:String(m.name||'').trim().slice(0,80)||'My calendar',url,events:[],lastSync:0,lastAttempt:Date.now(),error:''};
      feed.events=await getFeedEvents(feed);feed.lastSync=Date.now();s.feeds.push(feed);
      s=await refresh(s);break;
    }
    case 'removeFeed': {
      const removed=s.feeds.find(f=>f.id===m.id);
      s.feeds=s.feeds.filter(f=>f.id!==m.id);s.connected=s.googleConnected||s.feeds.length>0;s=await refresh(s);
      if(removed)await releaseOrigins([removed],s.feeds);
      break;
    }
    case 'disconnectGoogle': s.googleConnected=false;s.googleEvents=[];s.googleError='';s.googleLastSync=0;s.calendars=[];s.selectedCalendars=[];s.connected=s.feeds.length>0;await chrome.identity.clearAllCachedAuthTokens();s=await refresh(s);break;
    case 'pause': s.pausedUntil=s.pausedUntil>Date.now()?0:Date.now()+3600000;await clearActive(s);break;
    case 'disconnect': await clearActive(s);await chrome.identity.clearAllCachedAuthTokens();await releaseOrigins(s.feeds,[]);s={...initialState(),settings:s.settings};break;
    case 'demo': {
      s.deliveryError='';const now=Date.now();
      const e={key:`demo-${now}`,title:'Test reminder',start:now+120000,end:now+1800000,calendar:'Test reminder',calendarId:'demo',joinURL:'',htmlURL:'',demo:true};
      s.events.push(e);s.events.sort((a,b)=>a.start-b.start);
      await alert(s,{event:e,phase:s.settings.urgent,id:stamp(e),urgent:true},now);break;
    }
    case 'action': return acknowledge(s,m.id,m.action==='join'?'join':m.action==='snooze'?'snooze':'dismiss');
    case 'previewSound': {
      // Plays the chosen sound and volume before they are saved; nothing is stored.
      const preview=sanitiseSettings({...s.settings,...m.settings,sound:true});
      await stopAudio();await sound({settings:preview});return s;
    }
    case 'silence': await stopAudio();s.active=s.active.map(a=>({...a,audioUntil:0}));break;
    default: throw new Error('Unknown request');
  }
  await save(s);return tick(s);
}
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if(m.target==='audio') return false;
  if(sender.id!==chrome.runtime.id) return false;
  // Only OnTime's own pages may send commands; the tab bar script on web pages never sends messages.
  if(sender.url&&!sender.url.startsWith(chrome.runtime.getURL(''))) return false;
  serial(()=>handle(m)).then(state=>respond({ok:true,state:{...state,feeds:state.feeds.map(({url,events,...feed})=>feed)}}),e=>respond({ok:false,error:e.message}));return true;
});
chrome.alarms.onAlarm.addListener(a=>serial(async()=>{
  let s=await read();if(a.name==='sync'&&s.connected) s=await refresh(s);await tick(s);
}));
chrome.notifications.onClicked.addListener(()=>serial(openReminder));
chrome.notifications.onButtonClicked.addListener((nid,index)=>serial(async()=>{
  const s=await read(),a=s.active.find(x=>x.nid===nid);if(!a)return;
  if(index===1)await acknowledge(s,a.id,'snooze');else await openReminder();
}));
async function boot() {
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  // Session storage holds only the tab bar's display state, which the bar script on web pages must read.
  await chrome.storage.session?.setAccessLevel({accessLevel:'TRUSTED_AND_UNTRUSTED_CONTEXTS'});
  await chrome.alarms.create('heartbeat',{periodInMinutes:0.5});
  await chrome.alarms.create('sync',{periodInMinutes:1});
  let s=await read();await syncTabBar(s);if(s.connected)s=await refresh(s);await tick(s);
}
chrome.runtime.onInstalled.addListener(()=>serial(boot));
chrome.runtime.onStartup.addListener(()=>serial(boot));
