import {normaliseEvent,deduplicate} from './core.js';
export async function token(interactive=false) {
  if(!chrome.runtime.getManifest().oauth2?.client_id) throw new Error('Google sign-in is not available in this version of OnTime. Add your calendar with a calendar link instead.');
  const result=await chrome.identity.getAuthToken({interactive});
  const t=typeof result==='string'?result:result.token;
  if(!t) throw new Error('Google did not authorise calendar access. Please connect again.');
  return t;
}
async function request(path, accessToken, params={}) {
  const url=new URL('https://www.googleapis.com/calendar/v3/'+path);
  for(const [k,v] of Object.entries(params)) url.searchParams.set(k,String(v));
  const res=await fetch(url,{headers:{Authorization:`Bearer ${accessToken}`},signal:AbortSignal.timeout(15000),cache:'no-store'});
  if(res.status===401) {await chrome.identity.removeCachedAuthToken({token:accessToken}); throw new Error('Google sign-in expired. Reconnect it in Connections.');}
  if(res.status===403) throw new Error('Google denied calendar access. Reconnect and allow calendar access, or ask your administrator whether OnTime is allowed.');
  if(res.status===429) throw new Error('Google temporarily limited requests. OnTime will retry automatically.');
  if(!res.ok) throw new Error(`Calendar could not refresh (${res.status}). Cached reminders remain available.`);
  return res.json();
}
async function allPages(path,t,params) {
  let items=[],pageToken;
  do {const page=await request(path,t,{...params,...(pageToken?{pageToken}:{})});items.push(...(page.items||[]));pageToken=page.nextPageToken;} while(pageToken);
  return items;
}
export async function getCalendars(t) {
  const list=await allPages('users/me/calendarList',t,{maxResults:250});
  return list.filter(c=>!c.deleted).map(c=>({id:c.id,summary:c.summaryOverride||c.summary,primary:!!c.primary,backgroundColor:c.backgroundColor}));
}
export async function getEvents(t,calendars,now=Date.now()) {
  const batches=await Promise.all(calendars.map(async c=>{
    const events=await allPages(`calendars/${encodeURIComponent(c.id)}/events`,t,{singleEvents:true,orderBy:'startTime',timeMin:new Date(now-120000).toISOString(),timeMax:new Date(now+7*86400000).toISOString(),maxResults:250,showDeleted:false});
    return events.map(e=>normaliseEvent(e,c)).filter(Boolean);
  }));
  return deduplicate(batches.flat());
}
