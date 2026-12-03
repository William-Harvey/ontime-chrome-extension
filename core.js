import {SOUNDS,DEFAULT_SOUND} from './sounds.js';
export const DEFAULT_SETTINGS = { lead: 10, urgent: 2, sound: true, speech: false, volume: 55, repeat: true, window: true, notifications: true, hideTitles: false, final: true, finalAt: 0, tabBar: false, tone: DEFAULT_SOUND };
export function initialState() {
  return {settings:{...DEFAULT_SETTINGS}, connected:false, googleConnected:false, googleEvents:[], googleError:'', googleLastSync:0, feeds:[], events:[], calendars:[], selectedCalendars:[], lastSync:0, syncError:'', deliveryError:'', marks:{}, snoozes:{}, active:[], pausedUntil:0};
}
export function safeURL(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}
export function meetingURL(e) {
  const direct = e.conferenceData?.entryPoints?.find(p=>p.entryPointType==='video')?.uri || e.hangoutLink;
  if (safeURL(direct)) return safeURL(direct);
  const urls = `${e.location||''} ${e.description||''}`.match(/https:\/\/[^\s<>"']+/g)||[];
  return urls.map(u=>safeURL(u.replace(/&amp;/g,'&'))).find(u=> {
    if (!u) return false;
    return /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|webex\.com)$/.test(new URL(u).hostname);
  }) || '';
}
export function normaliseEvent(e, calendar) {
  if (e.status === 'cancelled' || !e.start?.dateTime || e.attendees?.some(a=>a.self && a.responseStatus==='declined')) return null;
  if (e.eventType && !['default','fromGmail'].includes(e.eventType)) return null;
  const start = Date.parse(e.start.dateTime), end = Date.parse(e.end?.dateTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return { key: `${e.iCalUID||calendar.id+':'+e.id}:${start}`, id:e.id, title:e.summary||'Untitled meeting', start,end,
    calendarId:calendar.id, calendar:calendar.summary||'Calendar', colour:calendar.backgroundColor||'#27796c',
    joinURL:meetingURL(e), htmlURL:safeURL(e.htmlLink), location:e.location||'', tentative:e.attendees?.some(a=>a.self && a.responseStatus==='tentative')||false };
}
export function stamp(e) { return `${e.key}|${e.start}`; }
export function deduplicate(events) { return [...new Map(events.map(e=>[e.key,e])).values()].sort((a,b)=>a.start-b.start); }
export function sanitiseSettings(input) {
  const s = {...DEFAULT_SETTINGS};
  for(const key of ['sound','speech','repeat','window','notifications','hideTitles','final','tabBar']) if(typeof input[key]==='boolean') s[key]=input[key];
  for(const [k,min,max] of [['lead',3,60],['urgent',1,5],['volume',0,100],['finalAt',-2,2]]) {
    const n=Number(input[k]); if(Number.isFinite(n)) s[k]=Math.min(max,Math.max(min,Math.round(n)));
  }
  if(Object.hasOwn(SOUNDS,input.tone)) s.tone=input.tone;
  // Reminders must run in order: first, then second, then the optional third.
  s.urgent=Math.min(s.urgent,s.lead-1); s.finalAt=Math.min(s.finalAt,s.urgent-1); return s;
}
// Minutes before the start for each enabled reminder, latest last. Negative means after the start.
export function phases(settings) { return [settings.lead, settings.urgent, ...(settings.final===false?[]:[settings.finalAt??0])]; }
// Automatic reminders more than two minutes late are skipped, counted from the last reminder.
export function lateLimit(settings) { return 120000 + Math.max(0, -Math.min(0, ...phases(settings).slice(-1)))*60000; }
export function phaseLabel(m) { return m>0?`${m} minute${m===1?'':'s'} before`:m===0?'At the start':`${-m} minute${m===-1?'':'s'} after the start`; }
export function phaseShort(m) { return m>0?`${m} min`:m===0?'at start':`${-m} min after`; }
// What the optional bar along the bottom of web pages shows: the earliest meeting inside its reminder window.
export function tabBarState(state, now) {
  const st=state.settings;
  if (!st.tabBar || state.pausedUntil>now) return null;
  for (const e of [...state.events].sort((a,b)=>a.start-b.start)) {
    const id=stamp(e);
    if (e.end<=now || state.marks[id] || state.snoozes[id]>now) continue;
    if (now<e.start-st.lead*60000 || now>e.start+lateLimit(st)) continue;
    return {id, level: now>=e.start-st.urgent*60000?'second':'first', title: st.hideTitles?'':e.title, start:e.start, test:!!e.demo};
  }
  return null;
}
export function dueAlerts(state, now) {
  if (state.pausedUntil > now) return [];
  const out=[];
  for(const e of state.events) {
    const id=stamp(e);
    if(e.end<=now || state.marks[id]) continue;
    const snooze=state.snoozes[id];
    if(snooze) { if(snooze<=now) out.push({event:e,phase:'snooze',id,urgent:true}); continue; }
    if(now>e.start+lateLimit(state.settings)) continue;
    const phase=phases(state.settings).filter(m=>e.start-m*60000<=now).at(-1);
    if(phase===undefined || state.marks[`${id}|${phase}`]) continue;
    out.push({event:e,phase,id,urgent:phase<=state.settings.urgent});
  }
  return out;
}
export function markAlert(state, alert, now) {
  delete state.snoozes[alert.id];
  for(const m of phases(state.settings)) if(alert.event.start-m*60000<=now) state.marks[`${alert.id}|${m}`]=now;
  if(alert.phase==='snooze') state.marks[`${alert.id}|snooze`]=now;
}
export function nextAlarm(state, now) {
  const future=[];
  if(state.pausedUntil>now) return state.pausedUntil;
  for(const e of state.events) {
    const id=stamp(e); if(state.marks[id] || e.end<=now) continue;
    if(state.snoozes[id]) { if(state.snoozes[id]>now) future.push(state.snoozes[id]); continue; }
    for(const m of phases(state.settings)) {
      const at=e.start-m*60000;
      if(at>now && !state.marks[`${id}|${m}`]) future.push(at);
    }
  }
  return future.length ? Math.min(...future) : null;
}
// Calendar links ("secret"/published iCal addresses) that OnTime can read. Each provider maps to the
// narrowest host permission Chrome must grant before the feed is fetched.
export const FEED_PROVIDERS = {
  google: {name:'Google Calendar', hosts:['calendar.google.com','www.google.com']},
  outlook: {name:'Outlook', hosts:['outlook.office365.com','outlook.office.com','outlook.live.com']},
  icloud: {name:'iCloud', hosts:[]}
};
export const FEED_LINK_HELP = 'Paste the private iCal link from Google Calendar, Outlook or iCloud. Open Help for step-by-step instructions.';
export function parseFeedURL(value) {
  let raw = String(value||'').trim();
  // Apple and Outlook often show webcal:// links; the same address is served over HTTPS.
  if (/^webcals?:\/\//i.test(raw)) raw = 'https://' + raw.replace(/^webcals?:\/\//i, '');
  let u; try { u = new URL(raw); } catch { throw new Error(FEED_LINK_HELP); }
  if (u.protocol!=='https:' || u.port || u.username || u.password || u.search || u.hash) throw new Error(FEED_LINK_HELP);
  const host = u.hostname.toLowerCase();
  if (FEED_PROVIDERS.google.hosts.includes(host)) {
    if (!/^\/calendar\/ical\/[^/]+\/(?:private-[a-zA-Z0-9]+|public)\/basic\.ics$/.test(u.pathname)) throw new Error('Use Google Calendar’s “Secret address in iCal format”. Open Help for where to find it.');
    // Use the canonical Google Calendar host; never send the secret to another origin.
    u.hostname = 'calendar.google.com';
    return {url:u.href, provider:'google', origin:'https://calendar.google.com/*'};
  }
  if (FEED_PROVIDERS.outlook.hosts.includes(host)) {
    if (!/^\/owa\/calendar\/(?:[^/]+\/){2,3}[A-Za-z]*calendar\.ics$/.test(u.pathname)) throw new Error('Use the ICS link from Outlook’s “Publish a calendar” setting. Open Help for where to find it.');
    return {url:u.href, provider:'outlook', origin:`https://${host}/*`};
  }
  if (/^p\d{1,3}-caldav\.icloud\.com$/.test(host)) {
    if (!/^\/published\/2\/[A-Za-z0-9_-]+$/.test(u.pathname)) throw new Error('Use the link from iCloud’s “Public Calendar” sharing option. Open Help for where to find it.');
    return {url:u.href, provider:'icloud', origin:'https://*.icloud.com/*'};
  }
  throw new Error(FEED_LINK_HELP);
}
export function validateFeedURL(value) { return parseFeedURL(value).url; }
