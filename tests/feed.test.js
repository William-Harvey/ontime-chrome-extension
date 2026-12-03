import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed,validateFeedURL,getFeedEvents} from '../feed.js';
import {parseFeedURL} from '../core.js';
const feed={id:'feed-test',name:'Work',url:'https://calendar.google.com/calendar/ical/user%40example.com/private-abc123/basic.ics'};
const now=Date.parse('2026-12-03T08:00:00Z');
const wrap=(body,extra='')=>`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//OnTime tests//EN\r\n${extra}${body}\r\nEND:VCALENDAR\r\n`;
const event=(body)=>`BEGIN:VEVENT\r\n${body}\r\nEND:VEVENT`;
test('valid Google iCal addresses are canonicalised, other destinations rejected',()=>{
  assert.equal(validateFeedURL(feed.url),feed.url);assert.equal(validateFeedURL(feed.url.replace('calendar.google.com','www.google.com')),feed.url);
  for(const u of ['http://calendar.google.com/calendar/ical/x/public/basic.ics','https://attacker.example/calendar.ics','https://calendar.google.com.attacker.example/calendar/ical/x/public/basic.ics','https://user:pass@calendar.google.com/calendar/ical/x/public/basic.ics','https://calendar.google.com/calendar/ical/x/public/basic.ics?send=secret'])assert.throws(()=>validateFeedURL(u));
});
test('reads folded titles, escaped text and meeting URL from Google feed',()=>{
  const items=parseFeed(wrap(event('UID:one\r\nDTSTART:20261203T100000Z\r\nDTEND:20261203T103000Z\r\nSUMMARY:Strategy\\, delivery and\r\n  planning\r\nDESCRIPTION:Join here\\nhttps://meet.google.com/abc-defg-hij')),feed,now);
  assert.equal(items.length,1);assert.equal(items[0].title,'Strategy, delivery and planning');assert.equal(items[0].joinURL,'https://meet.google.com/abc-defg-hij');assert.equal(items[0].start,Date.parse('2026-12-03T10:00:00Z'));
});
test('expands recurring events with EXDATE, moved occurrence and cancelled exception',()=>{
  const master=event('UID:weekly\r\nDTSTART:20261201T100000Z\r\nDTEND:20261201T103000Z\r\nRRULE:FREQ=DAILY;COUNT=8\r\nEXDATE:20261204T100000Z\r\nSUMMARY:Daily');
  const moved=event('UID:weekly\r\nRECURRENCE-ID:20261205T100000Z\r\nDTSTART:20261205T120000Z\r\nDTEND:20261205T123000Z\r\nSUMMARY:Moved');
  const cancelled=event('UID:weekly\r\nRECURRENCE-ID:20261206T100000Z\r\nSTATUS:CANCELLED');
  const items=parseFeed(wrap([master,moved,cancelled].join('\r\n')),feed,now);
  assert.deepEqual(items.map(e=>new Date(e.start).toISOString()),['2026-12-03T10:00:00.000Z','2026-12-05T12:00:00.000Z','2026-12-07T10:00:00.000Z','2026-12-08T10:00:00.000Z']);assert.equal(items[1].title,'Moved');
});
test('London recurring meeting retains local time across daylight-saving change',()=>{
  const tz='BEGIN:VTIMEZONE\r\nTZID:Europe/London\r\nBEGIN:DAYLIGHT\r\nDTSTART:19700329T010000\r\nTZOFFSETFROM:+0000\r\nTZOFFSETTO:+0100\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nDTSTART:19701025T020000\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n';
  const items=parseFeed(wrap(event('UID:dst\r\nDTSTART;TZID=Europe/London:20261024T100000\r\nDTEND;TZID=Europe/London:20261024T103000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:DST check'),tz),feed,Date.parse('2026-10-24T00:00:00Z'));
  assert.deepEqual(items.map(e=>new Date(e.start).toISOString()),['2026-10-24T09:00:00.000Z','2026-10-25T10:00:00.000Z','2026-10-26T10:00:00.000Z']);
});
test('all-day and cancelled series are excluded',()=>{
  const items=parseFeed(wrap(event('UID:day\r\nDTSTART;VALUE=DATE:20261203\r\nDTEND;VALUE=DATE:20261204\r\nSUMMARY:All day')+'\r\n'+event('UID:cancelled\r\nDTSTART:20261203T100000Z\r\nDTEND:20261203T103000Z\r\nSTATUS:CANCELLED\r\nRRULE:FREQ=DAILY;COUNT=4')),feed,now);assert.equal(items.length,0);
});
test('missing time zones fail visibly instead of silently moving a meeting',()=>{assert.throws(()=>parseFeed(wrap(event('UID:missing\r\nDTSTART;TZID=Europe/London:20261203T100000\r\nDTEND;TZID=Europe/London:20261203T103000')),feed,now),/time zone/);});
test('HTML responses and excessive data are rejected',()=>{assert.throws(()=>parseFeed('<html>Sign in</html>',feed,now),/did not return a calendar/);assert.throws(()=>parseFeed('x'.repeat(8*1024*1024+1),feed,now),/too large/);});
test('monthly recurrence respects ordinal weekdays',()=>{
  const items=parseFeed(wrap(event('UID:monthly\r\nDTSTART:20260105T100000Z\r\nDTEND:20260105T103000Z\r\nRRULE:FREQ=MONTHLY;BYDAY=1MO;COUNT=12\r\nSUMMARY:Monthly')),feed,now);assert.equal(items.length,1);assert.equal(new Date(items[0].start).toISOString(),'2026-12-07T10:00:00.000Z');
});
test('fetches only the Google feed without cookies or redirects and hides URL on error',async()=>{
  let options;globalThis.fetch=async(_,o)=>{options=o;return new Response(wrap(event('UID:one\r\nDTSTART:20261203T100000Z\r\nDTEND:20261203T103000Z')));};assert.equal((await getFeedEvents(feed,now)).length,1);assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  globalThis.fetch=async()=>{throw new Error(feed.url);};await assert.rejects(()=>getFeedEvents(feed,now),e=>!e.message.includes('private-')&&e.message.includes('could not refresh'));
});
test('Outlook and iCloud links are accepted with the narrowest host permission',()=>{
  const work='https://outlook.office365.com/owa/calendar/abc123@example.com/def456/calendar.ics';
  assert.deepEqual(parseFeedURL(work),{url:work,provider:'outlook',origin:'https://outlook.office365.com/*'});
  const personal='https://outlook.live.com/owa/calendar/00000000-0000-0000-0000-000000000000/7b6a/cid-6A3B/calendar.ics';
  assert.equal(parseFeedURL(personal).origin,'https://outlook.live.com/*');
  assert.equal(parseFeedURL('https://outlook.office365.com/owa/calendar/a@b.com/c/reachcalendar.ics').provider,'outlook');
  const apple=parseFeedURL('webcal://p52-caldav.icloud.com/published/2/MTIzNDU2Nzg5MDEyMzQ1Nk_abc-xyz');
  assert.deepEqual(apple,{url:'https://p52-caldav.icloud.com/published/2/MTIzNDU2Nzg5MDEyMzQ1Nk_abc-xyz',provider:'icloud',origin:'https://*.icloud.com/*'});
  assert.equal(parseFeedURL('webcal://calendar.google.com/calendar/ical/x/private-abc/basic.ics').provider,'google');
  for(const u of ['https://outlook.office365.com/owa/calendar/a/b/calendar.html','https://outlook.office365.com/owa/calendar/a/b/calendar.ics?x=1','https://evil.icloud.com/published/2/abc','https://p52-caldav.icloud.com/other/abc','https://p52-caldav.icloud.com.attacker.example/published/2/abc','http://outlook.live.com/owa/calendar/a/b/calendar.ics','webcal://attacker.example/calendar.ics'])assert.throws(()=>parseFeedURL(u),u);
});
test('iCloud may redirect between its own servers only',async()=>{
  const icloud={id:'f',name:'Home',url:'https://p52-caldav.icloud.com/published/2/abc'};const body=wrap(event('UID:one\r\nDTSTART:20261203T100000Z\r\nDTEND:20261203T103000Z'));
  let options;globalThis.fetch=async(_,o)=>{options=o;const r=new Response(body);Object.defineProperty(r,'url',{value:'https://p61-caldav.icloud.com/published/2/abc'});return r;};
  assert.equal((await getFeedEvents(icloud,now)).length,1);assert.equal(options.redirect,'follow');
  globalThis.fetch=async()=>{const r=new Response(body);Object.defineProperty(r,'url',{value:'https://attacker.example/x'});return r;};
  await assert.rejects(()=>getFeedEvents(icloud,now),/unexpected address/);
  globalThis.fetch=async()=>new Response('',{status:404});
  await assert.rejects(()=>getFeedEvents(feed,now),/no longer works/);
});
