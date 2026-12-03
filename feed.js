import ICAL from './vendor/ical.js';
import {deduplicate,meetingURL,safeURL,parseFeedURL} from './core.js';

export {validateFeedURL} from './core.js';
// Errors written for the user; anything else is replaced with a generic message that never includes the link.
class FeedError extends Error {}
const TOO_LARGE='This calendar is too large to read from a link. Remove older events or connect it another way.';
export function parseFeed(text,feed,now=Date.now()) {
  if(text.length>8*1024*1024)throw new FeedError(TOO_LARGE);
  if(!text.trimStart().startsWith('BEGIN:VCALENDAR'))throw new FeedError('The link did not return a calendar. Check the link, or reset it in your calendar app and add it again.');
  ICAL.TimezoneService.reset();
  let calendar;try{calendar=new ICAL.Component(ICAL.parse(text));}catch{throw new FeedError('This calendar could not be read. Check the link, or reset it in your calendar app and add it again.');}
  for(const c of calendar.getAllSubcomponents('vtimezone')){const zone=new ICAL.Timezone(c);ICAL.TimezoneService.register(zone.tzid,zone);}
  const components=calendar.getAllSubcomponents('vevent'),groups=new Map();
  for(const c of components){const uid=c.getFirstPropertyValue('uid');if(!uid)continue;if(!groups.has(uid))groups.set(uid,[]);groups.get(uid).push(c);}
  const out=[],min=now-120000,max=now+7*86400000,began=Date.now();let iterations=0;
  function timestamp(t){
    if(!t||t.isDate)return null;
    if(t.zone===ICAL.Timezone.localTimezone)throw new FeedError('This calendar has events without a time zone, so reminder times could be wrong. Add time zones to those events, or connect the calendar another way.');
    return t.toJSDate().getTime();
  }
  function add(item,startDate,endDate,uid){
    if(item.component.getFirstPropertyValue('status')==='CANCELLED'||startDate?.isDate)return;
    // A feed is not tied to an authenticated viewer, so attendee responses cannot identify its owner.
    const start=timestamp(startDate),end=timestamp(endDate);
    if(start===null||end===null||end<=start||end<=min||start>=max)return;
    const description=item.description||'',location=item.location||'';
    const conference=item.component.getFirstPropertyValue('x-google-conference');
    const joinURL=meetingURL({description,location,hangoutLink:conference});
    const eventURL=safeURL(item.component.getFirstPropertyValue('url'));
    out.push({key:`${uid}:${start}`,id:uid,title:item.summary||'Untitled meeting',start,end,calendarId:feed.id,calendar:feed.name||calendar.getFirstPropertyValue('x-wr-calname')||'Private calendar',joinURL,htmlURL:eventURL,location,source:'feed'});
  }
  for(const [uid,entries] of groups){
    const masters=entries.filter(c=>!c.hasProperty('recurrence-id'));
    const exceptions=entries.filter(c=>c.hasProperty('recurrence-id'));
    const master=masters.sort((a,b)=>(b.getFirstPropertyValue('sequence')||0)-(a.getFirstPropertyValue('sequence')||0))[0];
    if(!master){for(const c of exceptions){if(c.getFirstPropertyValue('status')==='CANCELLED')continue;const e=new ICAL.Event(c);add(e,e.startDate,e.endDate,uid);}continue;}
    const cancelled=new Set(exceptions.filter(c=>c.getFirstPropertyValue('status')==='CANCELLED').map(c=>c.getFirstPropertyValue('recurrence-id').toString()));
    const liveExceptions=exceptions.filter(c=>c.getFirstPropertyValue('status')!=='CANCELLED');
    const event=new ICAL.Event(master,{exceptions:liveExceptions,strictExceptions:true});
    if(master.getFirstPropertyValue('status')==='CANCELLED'||event.startDate?.isDate)continue;
    if(!event.isRecurring()){add(event,event.startDate,event.endDate,uid);continue;}
    // Iterate from the real DTSTART so COUNT, interval alignment and exclusions remain correct.
    const iterator=event.iterator();let occurrence;
    while((occurrence=iterator.next())){
      if(++iterations>150000||Date.now()-began>2500)throw new FeedError('This calendar has repeating events too complex to read safely from a link.');
      if(timestamp(occurrence)>=max)break;
      if(cancelled.has(occurrence.toString()))continue;
      const detail=event.getOccurrenceDetails(occurrence);
      add(detail.item,detail.startDate,detail.endDate,uid);
    }
    // An override may move into this week from an original occurrence outside the window.
    for(const c of liveExceptions){const e=new ICAL.Event(c);add(e,e.startDate,e.endDate,uid);}
  }
  return deduplicate(out);
}
export async function getFeedEvents(feed,now=Date.now()) {
  const {url,provider}=parseFeedURL(feed.url);
  let response;
  // iCloud may move a calendar between its pNN servers; other providers must not redirect.
  try{response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:provider==='icloud'?'follow':'error',signal:AbortSignal.timeout(15000)});}
  catch{throw new FeedError('Calendar could not refresh. Check your internet connection and the calendar link.');}
  if(provider==='icloud'&&!/^p\d{1,3}-caldav\.icloud\.com$/.test(new URL(response.url||url).hostname))throw new FeedError('iCloud returned an unexpected address. Remove and add this calendar again.');
  if(response.status===404||response.status===410)throw new FeedError('This calendar link no longer works. It may have been reset or unshared. Add the new link.');
  if(response.status===401||response.status===403)throw new FeedError('The calendar provider refused this link. Your organisation may block calendar sharing.');
  if(!response.ok)throw new FeedError(`Calendar could not refresh (error ${response.status}). OnTime will try again.`);
  if(Number(response.headers.get('content-length'))>8*1024*1024)throw new FeedError(TOO_LARGE);
  const reader=response.body.getReader(),decoder=new TextDecoder();let text='',bytes=0;
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>8*1024*1024){await reader.cancel();throw new FeedError(TOO_LARGE);}text+=decoder.decode(value,{stream:true});}
  text+=decoder.decode();
  try{return parseFeed(text,feed,now);}catch(e){if(e instanceof FeedError)throw e;throw new Error('This calendar contains an event OnTime cannot read safely.');}
}
