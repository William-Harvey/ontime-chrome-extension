import test from 'node:test';
import assert from 'node:assert/strict';
import {phases,tabBarState,initialState,normaliseEvent,deduplicate,dueAlerts,markAlert,nextAlarm,stamp,safeURL,meetingURL,sanitiseSettings} from '../core.js';
const start=Date.parse('2026-12-03T14:00:00Z');
function event(overrides={}){return {key:'meeting',title:'Review',start,end:start+1800000,...overrides};}
function state(e=event()){return {...initialState(),events:[e]};}
test('alerts escalate once at 10 minutes, 2 minutes, and start',()=>{const s=state();for(const offset of [10,2,0]){const now=start-offset*60000,a=dueAlerts(s,now);assert.equal(a.length,1);assert.equal(a[0].phase,offset);markAlert(s,a[0],now);assert.equal(dueAlerts(s,now).length,0);}});
test('waking late collapses missed phases to the most urgent one',()=>{const s=state(),a=dueAlerts(s,start-30000);assert.equal(a.length,1);assert.equal(a[0].phase,2);markAlert(s,a[0],start-30000);assert.equal(dueAlerts(s,start-30000).length,0);});
test('does not replay a meeting missed by more than two minutes',()=>{assert.equal(dueAlerts(state(),start+120001).length,0);});
test('snooze suppresses regular phases and resumes at the requested time',()=>{const s=state(),id=stamp(s.events[0]);s.snoozes[id]=start+60000;assert.equal(dueAlerts(s,start).length,0);const a=dueAlerts(s,start+60000);assert.equal(a[0].phase,'snooze');markAlert(s,a[0],start+60000);assert.equal(dueAlerts(s,start+60000).length,0);});
test('dismissal suppresses all later phases but rescheduled occurrence can alert',()=>{const s=state();s.marks[stamp(s.events[0])]=start-600000;assert.equal(dueAlerts(s,start).length,0);s.events[0].start+=600000;assert.equal(dueAlerts(s,start).length,1);});
test('pause prevents due alerts and schedules resume',()=>{const s=state();s.pausedUntil=start+60000;assert.equal(dueAlerts(s,start).length,0);assert.equal(nextAlarm(s,start),start+60000);});
test('simultaneous meetings retain separate reminders',()=>{const s=state();s.events.push(event({key:'another'}));assert.equal(dueAlerts(s,start).length,2);});
test('all-day, declined, cancelled and focus time do not generate meeting alerts',()=>{const c={id:'primary'};const e={id:'a',start:{dateTime:'2026-12-03T14:00:00Z'},end:{dateTime:'2026-12-03T15:00:00Z'}};assert.ok(normaliseEvent(e,c));for(const extra of [{status:'cancelled'},{start:{date:'2026-12-03'}},{attendees:[{self:true,responseStatus:'declined'}]},{eventType:'focusTime'}])assert.equal(normaliseEvent({...e,...extra},c),null);});
test('time-zone offsets resolve to the same instant and duplicate calendars merge',()=>{const c={id:'a'},e={id:'x',iCalUID:'same',start:{dateTime:'2026-12-03T09:00:00-05:00'},end:{dateTime:'2026-12-03T10:00:00-05:00'}};const a=normaliseEvent(e,c),b=normaliseEvent({...e,id:'y'},{id:'b'});assert.equal(a.start,start);assert.equal(deduplicate([a,b]).length,1);});
test('recurring instances remain distinct',()=>{const c={id:'a'},e={id:'x',iCalUID:'same',start:{dateTime:'2026-12-03T14:00:00Z'},end:{dateTime:'2026-12-03T15:00:00Z'}};assert.equal(deduplicate([normaliseEvent(e,c),normaliseEvent({...e,start:{dateTime:'2026-12-04T14:00:00Z'},end:{dateTime:'2026-12-04T15:00:00Z'}},c)]).length,2);});
test('untrusted links cannot execute code or open an insecure scheme',()=>{for(const url of ['javascript:alert(1)','data:text/html,test','http://example.com','https://u:p@example.com'])assert.equal(safeURL(url),'');assert.equal(meetingURL({description:'https://attacker.example/zoom.us'}),'');assert.equal(meetingURL({description:'https://teams.microsoft.com/l/meetup-join/abc'}),'https://teams.microsoft.com/l/meetup-join/abc');});
test('settings are bounded and urgent reminder stays after first reminder',()=>{const s=sanitiseSettings({lead:3,urgent:5,volume:500,speech:'true'});assert.equal(s.urgent,2);assert.equal(s.volume,100);assert.equal(s.speech,false);});
test('explicit snooze can re-alert after the automatic late-alert grace period',()=>{const s=state(),id=stamp(s.events[0]);s.snoozes[id]=start+240000;assert.equal(dueAlerts(s,start+240000)[0].phase,'snooze');assert.equal(dueAlerts(s,start+1800000).length,0);});
test('third reminder can be turned off or moved after the start, and keeps its order',()=>{
  const off={...state(),settings:{...initialState().settings,final:false}};let a=dueAlerts(off,start);assert.equal(a[0].phase,2);markAlert(off,a[0],start);assert.equal(dueAlerts(off,start+60000).length,0);assert.equal(nextAlarm(off,start),null);
  const late={...state(),settings:sanitiseSettings({final:true,finalAt:-2})};assert.deepEqual(phases(late.settings),[10,2,-2]);
  a=dueAlerts(late,start-120000);markAlert(late,a[0],start-120000);assert.equal(nextAlarm(late,start-120000),start+120000);
  a=dueAlerts(late,start+120000);assert.equal(a.length,1);assert.equal(a[0].phase,-2);assert.equal(a[0].urgent,true);
  assert.equal(sanitiseSettings({urgent:1,finalAt:2}).finalAt,0);assert.equal(sanitiseSettings({finalAt:-9}).finalAt,-2);
});
test('sound choice is limited to the five built-in sounds',()=>{assert.equal(sanitiseSettings({tone:'bell'}).tone,'bell');assert.equal(sanitiseSettings({tone:'__proto__'}).tone,'chime');assert.equal(sanitiseSettings({tone:'https://x'}).tone,'chime');});
test('reminder bar is green at the first reminder, orange from the second, and respects close conditions',()=>{
  const s={...state(),settings:{...initialState().settings,tabBar:true}};
  assert.equal(tabBarState(s,start-11*60000),null);assert.equal(tabBarState(s,start-10*60000).level,'first');assert.equal(tabBarState(s,start-2*60000).level,'second');assert.equal(tabBarState(s,start+60000).level,'second');assert.equal(tabBarState(s,start+180000),null);
  s.settings.hideTitles=true;assert.equal(tabBarState(s,start).title,'');
  s.snoozes[stamp(s.events[0])]=start+60000;assert.equal(tabBarState(s,start),null);delete s.snoozes[stamp(s.events[0])];
  s.marks[stamp(s.events[0])]=start;assert.equal(tabBarState(s,start),null);
  assert.equal(tabBarState({...state(),settings:{...initialState().settings,tabBar:false}},start),null);
});
