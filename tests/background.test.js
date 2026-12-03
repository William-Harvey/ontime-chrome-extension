import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,stamp} from '../core.js';
const handlers={},notifications=new Map(),alarms=new Map(),windows=[],tabs=[],audio=[];
let stored,offscreen=false,granted=true,released=[],requests=[],replyAPI=()=>({items:[]});
function event(name){return {addListener:fn=>handlers[name]=fn};}
globalThis.chrome={
  runtime:{id:'test-extension',getManifest:()=>({oauth2:{client_id:'test.apps.googleusercontent.com'}}),getURL:path=>'chrome-extension://test-extension/'+path,onMessage:event('message'),onInstalled:event('installed'),onStartup:event('startup'),sendMessage:async m=>{audio.push(m);return {ok:true};}},
  storage:{local:{get:async()=>({state:structuredClone(stored)}),set:async v=>{stored=structuredClone(v.state);},setAccessLevel:async()=>{}}},
  alarms:{create:async(k,v)=>alarms.set(k,v),clear:async k=>alarms.delete(k),onAlarm:event('alarm')},
  notifications:{create:async(k,v)=>notifications.set(k,v),clear:async k=>notifications.delete(k),onClicked:event('notification'),onButtonClicked:event('notificationButton')},
  windows:{getAll:async()=>windows,update:async()=>{},create:async o=>{windows.push({id:windows.length+1,tabs:[{url:o.url}]});}},
  tabs:{create:async o=>tabs.push(o)},
  offscreen:{hasDocument:async()=>offscreen,createDocument:async()=>{offscreen=true;}},
  tts:{stop:()=>{},speak:(_,__,callback)=>callback()},
  action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
  permissions:{contains:async()=>granted,remove:async({origins})=>{released.push(...origins);return true;}},
  identity:{getAuthToken:async()=>({token:'mock-test-token'}),removeCachedAuthToken:async()=>{},clearAllCachedAuthTokens:async()=>{}}
};
globalThis.fetch=async(url,opts)=>{requests.push({url:String(url),method:opts.method||'GET'});const data=replyAPI(new URL(url));return new Response(typeof data==='string'?data:JSON.stringify(data.body||data),{status:data.status||200});};
await import('../background.js');
function reset(){granted=true;released=[];stored=initialState();notifications.clear();alarms.clear();windows.length=0;tabs.length=0;audio.length=0;requests=[];replyAPI=()=>({items:[]});}
async function send(type,extra={}){return new Promise((resolve,reject)=>handlers.message({type,...extra},{id:'test-extension'},result=>result.ok?resolve(result.state):reject(new Error(result.error))));}
function makeEvent(key='meeting',offset=60000){const now=Date.now();return {key,title:'Planning review',start:now+offset,end:now+1800000,calendar:'Work',calendarId:'primary',joinURL:'https://meet.google.com/abc-defg-hij',htmlURL:'https://calendar.google.com/'};}
test('demo creates a persistent alert, notification, audio and only one reminder window',async()=>{reset();await send('demo');assert.equal(stored.active.length,1);assert.equal(notifications.size,1);assert.equal(windows.length,1);assert.ok(audio.some(a=>a.type==='play'));await handlers.alarm({name:'heartbeat'});assert.equal(notifications.size,1);});
test('snooze clears delivery then re-alerts; dismiss stops future phases',async()=>{reset();stored.events=[makeEvent()];await handlers.alarm({name:'heartbeat'});const id=stored.active[0].id;await send('action',{id,action:'snooze'});assert.equal(stored.active.length,0);assert.equal(notifications.size,0);assert.ok(stored.snoozes[id]>Date.now());stored.snoozes[id]=Date.now()-1000;await handlers.alarm({name:'heartbeat'});assert.equal(stored.active.length,1);await send('action',{id,action:'dismiss'});await handlers.alarm({name:'heartbeat'});assert.equal(stored.active.length,0);assert.equal(notifications.size,0);});
test('joining acknowledges only the selected meeting and opens a safe meeting URL',async()=>{reset();stored.events=[makeEvent('a'),makeEvent('b')];await handlers.alarm({name:'heartbeat'});assert.equal(stored.active.length,2);await send('action',{id:stored.active[0].id,action:'join'});assert.equal(stored.active.length,1);assert.equal(tabs[0].url,'https://meet.google.com/abc-defg-hij');assert.equal(notifications.size,1);});
test('pause silences and clears active notifications; resume restores scheduling',async()=>{reset();stored.events=[makeEvent()];await handlers.alarm({name:'heartbeat'});await send('pause');assert.equal(notifications.size,0);assert.equal(stored.active.length,0);assert.ok(stored.pausedUntil>Date.now());assert.equal(alarms.get('next-meeting').when,stored.pausedUntil);await send('pause');assert.equal(stored.pausedUntil,0);});
test('calendar sync removes cancelled events and their already active reminder',async()=>{reset();stored.connected=true;stored.selectedCalendars=['primary'];stored.events=[makeEvent()];await handlers.alarm({name:'heartbeat'});replyAPI=url=>url.pathname.endsWith('calendarList')?{items:[{id:'primary',primary:true,summary:'Work'}]}:{items:[]};await send('sync');assert.equal(stored.events.length,0);assert.equal(stored.active.length,0);assert.equal(notifications.size,0);assert.ok(stored.lastSync);assert.ok(requests.every(r=>r.method==='GET'));});
test('failed sync preserves cached schedule and exposes connection error',async()=>{reset();stored.connected=true;stored.events=[makeEvent('future',3600000)];replyAPI=()=>({status:401,body:{error:{}}});await send('sync');assert.equal(stored.events.length,1);assert.match(stored.syncError,/sign-in expired/);});
test('calendar list and event pagination are followed, duplicates merge',async()=>{reset();let eventPages=0;replyAPI=url=>{if(url.pathname.endsWith('calendarList'))return {items:[{id:'primary',primary:true,summary:'Work'}]};eventPages++;const item={id:'x',iCalUID:'same',summary:'Paged event',start:{dateTime:new Date(Date.now()+3600000).toISOString()},end:{dateTime:new Date(Date.now()+7200000).toISOString()}};item.start.dateTime='2026-12-05T12:00:00Z';item.end.dateTime='2026-12-05T13:00:00Z';return {items:[item],...(!url.searchParams.get('pageToken')?{nextPageToken:'page2'}:{})};};await send('connect');assert.equal(eventPages,2);assert.equal(stored.events.length,1);assert.equal(stored.connected,true);});
test('disconnect clears cached meetings and active reminders',async()=>{reset();await send('demo');await send('disconnect');assert.equal(stored.events.length,0);assert.equal(stored.active.length,0);assert.equal(notifications.size,0);assert.equal(stored.connected,false);});
test('startup reconstructs heartbeat, sync and future meeting alarms',async()=>{reset();stored.events=[makeEvent('future',3600000)];await handlers.startup();assert.ok(alarms.has('heartbeat'));assert.ok(alarms.has('sync'));assert.ok(alarms.has('next-meeting'));});
test('simultaneous actions are serialised without losing settings or pause state',async()=>{reset();await Promise.all([send('settings',{settings:{volume:22}}),send('pause')]);assert.equal(stored.settings.volume,22);assert.ok(stored.pausedUntil>Date.now());});
test('private feed connects without OAuth, redacts its URL and removes cleanly',async()=>{
  reset();const start=new Date(Date.now()+3600000).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');const end=new Date(Date.now()+7200000).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  replyAPI=()=>`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:feed-one\r\nDTSTART:${start}\r\nDTEND:${end}\r\nSUMMARY:Private meeting\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  const state=await send('addFeed',{name:'Private work',url:'https://calendar.google.com/calendar/ical/user%40example.com/private-abc123/basic.ics'});
  assert.equal(stored.googleConnected,false);assert.equal(stored.connected,true);assert.equal(state.events.length,1);assert.equal(state.feeds[0].url,undefined);assert.ok(stored.feeds[0].url);assert.ok(requests.every(r=>new URL(r.url).hostname==='calendar.google.com'));
  await send('removeFeed',{id:state.feeds[0].id});assert.equal(stored.events.length,0);assert.equal(stored.connected,false);assert.deepEqual(released,['https://calendar.google.com/*']);
});
test('Google and feeds coexist; disconnecting Google preserves feed meetings',async()=>{
  reset();stored.googleConnected=true;stored.connected=true;stored.googleEvents=[makeEvent('google',3600000)];stored.feeds=[{id:'feed',name:'Private',url:'https://calendar.google.com/calendar/ical/a/private-abc/basic.ics',events:[makeEvent('private',3600000)],lastSync:Date.now(),lastAttempt:Date.now(),error:''}];
  await send('disconnectGoogle');assert.equal(stored.connected,true);assert.equal(stored.googleConnected,false);assert.equal(stored.events.length,1);assert.equal(stored.events[0].key,'private');assert.equal(requests.length,0);
});
test('calendar link is refused when Chrome has not granted its host',async()=>{
  reset();granted=false;
  await assert.rejects(()=>send('addFeed',{name:'Work',url:'https://outlook.office365.com/owa/calendar/a@b.com/c/calendar.ics'}),/did not allow/);
  assert.equal(stored.feeds.length,0);assert.equal(requests.length,0);
});
test('removing one of two links from a provider keeps that provider permission',async()=>{
  reset();const f=(id,url)=>({id,name:id,provider:'outlook',url,events:[],lastSync:Date.now(),lastAttempt:Date.now(),error:''});
  stored.connected=true;stored.feeds=[f('a','https://outlook.office365.com/owa/calendar/a@b.com/c/calendar.ics'),f('b','https://outlook.office365.com/owa/calendar/x@b.com/y/calendar.ics')];
  await send('removeFeed',{id:'a'});assert.deepEqual(released,[]);assert.equal(stored.feeds.length,1);
  await send('disconnect');assert.deepEqual(released,['https://outlook.office365.com/*']);
});
test('sound preview plays the unsaved choice without saving it',async()=>{
  reset();await send('previewSound',{settings:{tone:'alarm',volume:80}});const play=audio.find(a=>a.type==='play');assert.equal(play.sound,'alarm');assert.equal(play.volume,0.8);assert.equal(stored.settings.tone,'chime');
});
test('web pages cannot send commands to OnTime',async()=>{reset();let replied=false;const kept=handlers.message({type:'disconnect'},{id:'test-extension',url:'https://example.org/'},()=>{replied=true;});assert.equal(kept,false);assert.equal(replied,false);});
