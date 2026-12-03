// Builds the Chrome Web Store upload: dist/ontime-<version>.zip
// Ships only runtime files. Leaves out tests, docs and tools, and removes the development "key" field.
import {readFileSync,writeFileSync,mkdirSync,rmSync,cpSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const files=['index.html','reminder.html','offscreen.html','styles.css','app.js','background.js','calendar.js','client.js','core.js','feed.js','offscreen.js','reminder.js','sounds.js','tabbar.js','icons','vendor'];
const manifest=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8'));
delete manifest.key;
const warnings=[];
if(!manifest.oauth2?.client_id)warnings.push('No Google OAuth client in manifest.json: Google sign-in will be hidden. Calendar links still work. See PUBLISHING.md.');
const stage=join(root,'dist','stage'),zip=join(root,'dist',`ontime-${manifest.version}.zip`);
rmSync(stage,{recursive:true,force:true});mkdirSync(stage,{recursive:true});rmSync(zip,{force:true});
for(const f of files){if(!existsSync(join(root,f)))throw new Error(`Missing ${f}`);cpSync(join(root,f),join(stage,f),{recursive:true});}
writeFileSync(join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
execFileSync('zip',['-r','-X','-q',zip,'.','-x','.*','*/.*'],{cwd:stage});
rmSync(stage,{recursive:true,force:true});
console.log(`Created ${zip}`);for(const w of warnings)console.warn(`Warning: ${w}`);
