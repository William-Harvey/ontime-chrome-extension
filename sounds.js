// Reminder sounds, synthesised locally. Each note: frequency (Hz), start and decay (seconds), waveform, relative peak.
const n=(f,t,d,type='sine',peak=1)=>({f,t,d,type,peak});
export const SOUNDS={
  chime:{name:'Chime',notes:[n(659.25,0,.7),n(830.61,.16,.7),n(987.77,.32,.8)]},
  bell:{name:'Bell',notes:[n(880,0,1.8),n(2428.8,0,.9,'sine',.25),n(659.25,.5,1.8),n(1819.5,.5,.9,'sine',.25)]},
  marimba:{name:'Marimba',notes:[n(523.25,0,.35,'triangle'),n(659.25,.13,.35,'triangle'),n(783.99,.26,.35,'triangle'),n(1046.5,.39,.6,'triangle')]},
  beeps:{name:'Beeps',notes:[0,.2,.4,.6].map(t=>n(1000,t,.12,'square',.35))},
  alarm:{name:'Alarm',notes:[0,.16,.32,.48,.64,.8].map((t,i)=>n(i%2?660:880,t,.14,'sawtooth',.4))}
};
export const DEFAULT_SOUND='chime';
// Volume slider (0–1) to gain. Hearing is logarithmic, so a squared curve makes each step of the slider audible.
export function volumeGain(volume){const v=Math.min(1,Math.max(0,Number(volume)||0));return v*v;}
