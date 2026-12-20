'use strict';
// Administrative candidate only: compile the same canonical source functions but
// exclude the original result/assessment engines, mixed seed, and broad dispatch.
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
const dir=path.join(root,'cloudflare/free-shared-test'),dst=path.join(dir,'src/engine.generated.js');
const read=n=>fs.readFileSync(path.join(root,'src',n+'.gs'),'utf8');
const source=['Config','Util','Policy','Store','AuthAudit'].map(read);
const records=read('Records'),guard=/  guardCourse_\(ctx, action, courseId, extra\) \{[\s\S]*?\n  \},/.exec(records);
if(!guard)throw Error('Original guardCourse_ not found');
source.push('const Records = {\n'+guard[0]+'\n};');
source.push(...['Courses','Soldiers','Assignments'].map(read));
const code=read('Code'),methods=['courses.list','courses.org','soldiers.list','soldiers.card','soldiers.create','soldiers.update','assignments.list','assignments.mine','assignments.create','assignments.setActive'];
const entries=methods.map(m=>{const line=code.split('\n').find(l=>l.trimStart().startsWith("'"+m+"':"));if(!line)throw Error('Missing source route '+m);return line;});
const apiStart=code.indexOf('function api(method, args)'),apiEnd=code.indexOf('\n/**\n * Time-driven trigger',apiStart),who=code.indexOf('function whoAmI()');
if([apiStart,apiEnd,who].some(x=>x<0))throw Error('Canonical dispatcher changed');
source.push('const API_ = {\n'+entries.join('\n')+'\n};\n'+code.slice(apiStart,apiEnd)+'\n'+code.slice(who));
const names=Array.from(new Set(source.flatMap(s=>Array.from(s.matchAll(/^(?:const|class) ([A-Za-z_][A-Za-z0-9_]*)/gm)).map(m=>m[1])))).concat(['api','whoAmI']);
fs.writeFileSync(dst,'// GENERATED: administrative candidate only; original reviewed source functions\nexport function loadEngine(console, CacheService, PropertiesService, DriveApp, SpreadsheetApp, UrlFetchApp, ScriptApp, HtmlService, MailApp, GmailApp) {\n'+source.join('\n;\n')+'\n;return {'+names.join(',')+'};\n}\n');
fs.rmSync(path.join(dir,'src/seed.generated.js'),{force:true});
const READ=['whoAmI','courses.list','courses.org','soldiers.list','soldiers.card'],WRITE=['soldiers.create','soldiers.update'];
fs.writeFileSync(path.join(dir,'src/route_table.generated.js'),'export const READ='+JSON.stringify(READ)+';\nexport const WRITE='+JSON.stringify(WRITE)+';\nexport const BLOCKED=[];\nexport function classify(m){return READ.includes(m)?"read":WRITE.includes(m)?"write":"unknown";}\n');
(async()=>{const {SCHEMA}=await import(require('url').pathToFileURL(path.join(dir,'src/schema.js')).href);fs.mkdirSync(path.join(dir,'migrations'),{recursive:true});fs.writeFileSync(path.join(dir,'migrations/0001_init.sql'),'-- Administrative synthetic TEST schema\n'+SCHEMA.join(';\n')+';\n');console.log('Administrative engine built');})().catch(e=>{console.error(e);process.exit(1);});

