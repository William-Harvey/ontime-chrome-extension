import {SOUNDS,DEFAULT_SOUND,volumeGain} from './sounds.js';
let ctx,timer,stopTimer;
function stop() {clearInterval(timer);clearTimeout(stopTimer);if(ctx){ctx.close().catch(()=>{});ctx=null;}}
async function play(id,volume) {
  if(!ctx)ctx=new AudioContext();await ctx.resume();
  const level=volumeGain(volume);if(!level)return;
  // A compressor keeps overlapping notes from clipping at full volume.
  const master=ctx.createGain(),limiter=ctx.createDynamicsCompressor();
  master.gain.value=level*0.32;master.connect(limiter);limiter.connect(ctx.destination);
  for(const note of (SOUNDS[id]||SOUNDS[DEFAULT_SOUND]).notes) {
    const o=ctx.createOscillator(),g=ctx.createGain(),at=ctx.currentTime+note.t;
    o.type=note.type;o.frequency.value=note.f;g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(note.peak,at+0.015);g.gain.exponentialRampToValueAtTime(0.0001,at+note.d);
    o.connect(g);g.connect(master);o.start(at);o.stop(at+note.d+0.05);
  }
}
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if(m.target!=='audio'||sender.id!==chrome.runtime.id)return false;
  stop();
  if(m.type==='stop'){respond({ok:true});return false;}
  const remaining=Math.min(120000,Math.max(0,m.until-Date.now()));
  if(!remaining){respond({ok:true});return false;}
  play(m.sound,m.volume).then(()=>respond({ok:true}),()=>respond({ok:false}));
  if(remaining>30000)timer=setInterval(()=>{play(m.sound,m.volume).catch(()=>{});},20000);
  stopTimer=setTimeout(stop,remaining);return true;
});
