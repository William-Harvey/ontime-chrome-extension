export const isExtension=!!globalThis.chrome?.runtime?.id;
export async function api(type,extra={}) {
  if(!isExtension)throw new Error('Open OnTime from the Chrome toolbar.');
  const r=await chrome.runtime.sendMessage({type,...extra});
  if(!r?.ok)throw new Error(r?.error||'OnTime did not respond. Reload it at chrome://extensions.');
  return {...r.state,configured:!!chrome.runtime.getManifest().oauth2?.client_id,extensionId:chrome.runtime.id};
}
export function watch(callback) {chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.state)callback();});}
export function node(tag,cls,text) {const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
// Use the person's own browser locale and clock format.
export function time(value) {return new Date(value).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});}
export function date(value) {return new Date(value).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'});}
export function platform(e) {try{const host=new URL(e.joinURL).hostname;if(host.includes('google'))return 'Google Meet';if(host.includes('zoom'))return 'Zoom';if(host.includes('teams'))return 'Microsoft Teams';if(host.includes('webex'))return 'Webex';return 'Video meeting';}catch{return e.location||'Calendar event';}}
