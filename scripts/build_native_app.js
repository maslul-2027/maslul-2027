// Candidate-only Cloudflare asset build. Original full native build remains in the base branch.
// Never embed the browser engine, original domain modules, report exporters, or legacy seed.
'use strict';
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
if(!process.argv.includes('--cf')) throw Error('This candidate supports only the administrative Cloudflare asset build');
const out=path.join(root,'cloudflare/free-shared-test/public');
const css=['app.css','ds.css','v6.css','v7.css'].map(x=>fs.readFileSync(path.join(root,'native',x),'utf8')).join('\n');
const app=fs.readFileSync(path.join(root,'native/app.js'),'utf8');
if(app.includes('/*DOMAINS*/'))throw Error('Unreviewed frontend modules must not be bundled');
const client=fs.readFileSync(path.join(root,'native/cf_client.js'),'utf8').replace('__WRITE_SRC__','^(?:soldiers[.]create|soldiers[.]update)$');
const shell=fs.readFileSync(path.join(root,'native/shell.html'),'utf8');
let stamp=process.env.GITHUB_SHA||'';if(!stamp){try{stamp=require('child_process').execSync('git rev-parse HEAD',{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch(e){stamp='local-candidate';}}
const html=shell.replace('/*CSS*/',()=>css).replace('/*APP*/',()=>app.replace(/<\/script/gi,'<\\/script'))
.replace('</head>','<meta name="maslul-build" content="'+stamp.replace(/[^A-Za-z0-9_-]/g,'')+'"></head>')
.replace('./engine.js','./client.js').replace(/<script>if\('serviceWorker'[\s\S]*?<\/script>/,'')
.replace('DEMO · נתונים לדוגמה','TEST · נתונים סינתטיים')
.replace('זוהי הדגמה עצמאית ללא חיבור לנתוני הקורס. אין להזין מידע אישי או מבצעי.','סביבת בדיקה מנהלית — נתונים סינתטיים בלבד. אין להזין מידע אישי או מבצעי.');
// This exact repo-local output is generated and untracked. Remove stale prior assets.
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'index.html'),html);fs.writeFileSync(path.join(out,'client.js'),client);
fs.mkdirSync(path.join(out,'fonts'),{recursive:true});
for(const f of ['Alef-Regular.woff','Alef-Bold.woff','MiriamLibre-Bold.woff','OFL.txt']) fs.copyFileSync(path.join(root,'native/fonts',f),path.join(out,'fonts',f));
for(const f of ['manifest.webmanifest','icon.svg']) if(fs.existsSync(path.join(root,'preview',f)))fs.copyFileSync(path.join(root,'preview',f),path.join(out,f));
fs.writeFileSync(path.join(out,'_headers'),"/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  Cache-Control: no-cache\n  Cross-Origin-Resource-Policy: same-origin\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\n");
console.log('Administrative assets built:',out);

