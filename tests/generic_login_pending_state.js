// Generic sign-in UI state regression. Uses a tiny DOM stub and deferred responses.
// No network, no real credentials, no application data or server authentication logic.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const input = process.argv[2] || path.join(__dirname, '..', 'native', 'cf_client.js');
const file = fs.readFileSync(input, 'utf8');
const a = file.indexOf('  function el(t, a, kids)');
const b = file.indexOf('  function enrollUI(token)', a);
assert.ok(a >= 0 && b > a, 'sign-in UI source boundaries missing');
const loginUi = file.slice(a, b);

class Node {
  constructor(tag) { this.tag=tag; this.children=[]; this.attrs={}; this.events={}; this.value=''; this.hidden=false; this.disabled=false; this.textContent=''; }
  setAttribute(k,v){ this.attrs[k]=String(v); if(k==='id') this.id=String(v); if(k==='hidden') this.hidden=true; }
  removeAttribute(k){ delete this.attrs[k]; if(k==='hidden') this.hidden=false; }
  append(...kids){this.children.push(...kids);}
  addEventListener(k,fn){this.events[k]=fn;}
  focus(){}
}
function fixture(){
  const body=new Node('body'), calls=[], reloads=[], enrollments=[];
  const doc={body,createElement:tag=>new Node(tag),querySelector:()=>null,getElementById(id){
    function find(n){if(!n||typeof n==='string')return null;if(n.id===id)return n;for(const c of n.children){const found=find(c);if(found)return found;}return null;}
    return find(body);
  }};
  const sandbox={document:doc,location:{reload:()=>reloads.push(true)},sessionStorage:{setItem(){}},setTimeout(){},SK:'fixture',CSRF:'',http(method,url){return new Promise(resolve=>calls.push({method,url,resolve}));},enrollUI:token=>enrollments.push(token)};
  vm.createContext(sandbox);vm.runInContext(loginUi+'\nloginUI(false);', sandbox);
  const id=s=>doc.getElementById(s);
  const go=id('auGo'), login=id('auTab_login'), register=id('auTab_register'), rec=id('auRecLink'), back=id('auBack'), email=id('auEmail'), pin=id('auCode'), name=id('auName'), msg=id('auMsg');
  const card=id('auth').children[0], form=card.children.find(n=>n.tag==='form');
  assert.ok(form);
  const submit=()=>form.events.submit({preventDefault(){}});
  return {calls,reloads,enrollments,go,login,register,rec,back,email,pin,name,msg,form,submit};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function locked(f){for(const n of [f.go,f.login,f.register,f.rec,f.back])assert.equal(n.disabled,true,'all mode and submit buttons must be disabled while pending');assert.equal(f.form.attrs['aria-busy'],'true');}
function unlocked(f){for(const n of [f.go,f.login,f.register,f.rec,f.back])assert.equal(n.disabled,false,'controls must be restored after response');assert.equal(f.form.attrs['aria-busy'],undefined);}
(async()=>{
  // A failed login must remain a login response and permit recovery.
  let f=fixture();f.submit();assert.equal(f.calls.length,1);locked(f);
  f.register.onclick();f.rec.onclick();f.submit();
  assert.equal(f.calls.length,1,'duplicate submit must not send a second request');
  assert.equal(f.login.attrs['aria-pressed'],'true','mode stays on original request');
  f.calls[0].resolve({ok:false,message:'fixture error'});await tick();
  unlocked(f);assert.equal(f.msg.textContent,'fixture error');assert.equal(f.reloads.length,0);
  f.register.onclick();assert.equal(f.register.attrs['aria-pressed'],'true');
  console.log('PASS pending login: mode protected, duplicate submit blocked, error shown, controls restored');
  // A register response must never be mistaken for a successful login.
  f=fixture();f.register.onclick();f.submit();locked(f);f.login.onclick();f.rec.onclick();
  assert.equal(f.register.attrs['aria-pressed'],'true');
  f.calls[0].resolve({ok:true});await tick();
  unlocked(f);assert.equal(f.msg.className,'msg ok');assert.equal(f.reloads.length,0);
  console.log('PASS pending registration: correct confirmation, no unexpected redirect');
  // Success in the original login mode preserves existing behavior.
  f=fixture();f.submit();locked(f);f.register.onclick();
  f.calls[0].resolve({ok:true});await tick();
  assert.equal(f.reloads.length,1);assert.equal(f.enrollments.length,0);
  console.log('PASS pending login success: expected continuation only');
  // An invalid response must never be interpreted as a successful sign-in.
  f=fixture();f.submit();locked(f);
  f.calls[0].resolve({ok:'true'});await tick();
  unlocked(f);assert.equal(f.reloads.length,0);assert.equal(f.msg.className,'msg err');
  console.log('PASS malformed sign-in response: no redirect and controls restored');
  // Even valid JSON null is not a valid response envelope; a retry stays possible.
  f=fixture();f.submit();locked(f);
  f.calls[0].resolve(null);await tick();
  unlocked(f);assert.equal(f.reloads.length,0);assert.equal(f.msg.className,'msg err');
  f.submit();assert.equal(f.calls.length,2);f.calls[1].resolve({ok:true});await tick();
  assert.equal(f.reloads.length,1);
  console.log('PASS null sign-in response: retry works');
  console.log('GENERIC SIGN-IN UI: 5/5 mocked-response scenarios passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
