import {api,watch,node,time,platform} from './client.js';
let lastSignature='',state;
const container=document.getElementById('reminders');
function countdown(){for(const el of document.querySelectorAll('[data-start]')){const seconds=Math.ceil((Number(el.dataset.start)-Date.now())/1000);el.textContent=seconds>0?`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:'Starting now';}}
async function action(id,type,button){button.disabled=true;try{state=await api('action',{id,action:type});await load();}catch(e){button.disabled=false;const p=node('p','notice',e.message);container.prepend(p);}}
function button(label,id,type,cls='button'){const b=node('button',cls,label);b.onclick=()=>action(id,type,b);return b;}
async function load(){state=await api('state');const signature=JSON.stringify(state.active);if(signature===lastSignature)return;lastSignature=signature;container.replaceChildren();
  if(!state.active.length){const empty=node('div','reminder-card reminder-empty');empty.append(node('span','eyebrow','ALL SET'),node('h1','','You’re up to date.'),node('p','','There are no reminders waiting for acknowledgement.'));const b=node('button','button','Close reminder');b.onclick=()=>window.close();empty.append(b);container.append(empty);return;}
  for(const a of state.active){const e=a.event,card=node('article','reminder-card');card.append(node('span','eyebrow',e.demo?'TEST REMINDER':'YOUR NEXT MEETING'),node('h1','',e.title));const meta=node('div','meeting-meta');meta.append(node('span','',`${time(e.start)} – ${time(e.end)}`),node('span','',e.demo?'This is a test — no real meeting':platform(e)));card.append(meta);const count=node('div','countdown');count.dataset.start=e.start;count.setAttribute('aria-live','off');card.append(count,node('div','countdown-label','Until your meeting starts'));
    const actions=node('div','meeting-actions');if(e.demo)actions.append(button('Acknowledge test ✓',a.id,'dismiss','button primary'));else if(e.joinURL||e.htmlURL)actions.append(button(e.joinURL?'Join meeting ↗':'Open calendar event ↗',a.id,'join','button primary'));else actions.append(button('I’m ready ✓',a.id,'dismiss','button primary'));
    actions.append(button('Snooze 2 minutes',a.id,'snooze'));card.append(actions);
    if(Date.now()+120000>e.start)card.append(node('p','footnote','Snoozing will remind you after the meeting starts.'));
    card.append(button('Dismiss this meeting’s reminders',a.id,'dismiss','text-button dismiss'));container.append(card);
  }countdown();
}
document.getElementById('silence').onclick=async()=>{await api('silence');document.getElementById('silence').textContent='Sound silenced';};watch(()=>load().catch(()=>{}));await load();setInterval(countdown,1000);
