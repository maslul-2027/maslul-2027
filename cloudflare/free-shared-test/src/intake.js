// Owner-approved group intake + legacy single-use intake, SYNTHETIC TEST ONLY.
// The bearer token can submit a request but cannot read any record or authenticate.
// Only an admin can issue, inspect, revoke or approve; approval uses the canonical engine.
import { AuthError, needAdmin } from './auth.js';
import { randToken, sha256Hex, hmacHex, seal, open } from './util.js';
import { transaction, callEngine, engineEmail } from './host.js';
import { isConflict } from './store.js';

const BAD = () => new AuthError('BAD_TOKEN', 'הקישור אינו תקף, נוצל או שפג תוקפו.');
const invalid = m => new AuthError('INVALID', m);
const object = x => x && typeof x === 'object' && !Array.isArray(x);
const keys = (x, allowed) => { if (!object(x) || Object.keys(x).some(k => !allowed.includes(k))) throw invalid('שדות הטופס אינם תקינים.'); };
const text = (x, label, min, max) => { if (typeof x !== 'string') throw invalid(label + ' — ערך לא תקין.'); const s = x.trim(); if (s.length < min || s.length > max || /[\x00-\x1f\x7f]/.test(s)) throw invalid(label + ' — ערך לא תקין.'); return s; };
const id = x => text(x, 'מזהה', 1, 100);
const tokenHash = t => { if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(t)) throw BAD(); return sha256Hex('intake-v1|' + t); };
const contactData = x => {
  keys(x, ['name','relation','phone','profile']);
  const name = text(x.name, 'שם איש קשר', 2, 100), relation = x.relation === undefined ? 'לא צוין' : text(x.relation, 'קרבה', 2, 50), raw = text(x.phone, 'טלפון איש קשר', 7, 30);
  if (!/^\+?[\d\s().-]+$/.test(raw)) throw invalid('מספר הטלפון של איש הקשר אינו תקין.');
  const digits = raw.replace(/\D/g, ''); if (digits.length < 7 || digits.length > 15) throw invalid('מספר הטלפון של איש הקשר אינו תקין.');
  const result={ name, relation, phone: (raw.startsWith('+') ? '+' : '') + digits };
  if(x.profile!==undefined){
    const spec=[["national_id","תעודת זהות","text",12],["birth_date","תאריך לידה","date",10],["phone","טלפון אישי","tel",30],["address","כתובת","text",200],["mother_name","שם האם","text",100],["mother_phone","טלפון האם","tel",30],["father_name","שם האב","text",100],["father_phone","טלפון האב","tel",30],["civil_license","רישיון נהיגה אזרחי","text",50],["uniform_size","מידת מדים","text",30],["shirt_size","מידת חולצה","text",30],["discharge_date","תאריך שחרור","date",10]];keys(x.profile,spec.map(f=>f[0]));result.profile={};
    for(const f of spec){if(!Object.prototype.hasOwnProperty.call(x.profile,f[0]))continue;const v=text(x.profile[f[0]],f[1],0,f[3]);let n=v;
      if(v && f[2]==='date' && (!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))throw invalid(f[1]+' אינו תקין.');
      if(v && f[2]==='tel'){if(!/^\+?[\d\s().-]+$/.test(v))throw invalid(f[1]+' אינו תקין.');const digits=v.replace(/\D/g,'');if(digits.length<7||digits.length>15)throw invalid(f[1]+' אינו תקין.');n=(v.startsWith('+')?'+':'')+digits;}
      if(v && f[0]==='national_id' && !/^\d{1,12}$/.test(v))throw invalid('תעודת זהות — ספרות בלבד.');
      if(v && ['shirt_size','uniform_size'].includes(f[0]) && !['XS','S','M','L','XL','XXL','3XL','4XL','אחר'].includes(v))throw invalid(f[1]+' — בחרו מהרשימה.');
      if(v && f[0]==='civil_license' && !['יש','אין','לא ידוע'].includes(v))throw invalid('בחרו תשובה לרישיון נהיגה מהרשימה.');
      result.profile[f[0]]=n;
    }
  }
  return result;
};
export function cleanIntake(data) {
  keys(data, ['full_name','personal_number','gender','enlistment_date','pakal','contact']);
  const full_name = text(data.full_name, 'שם מלא', 1, 100), personal_number = text(data.personal_number, 'מספר אישי', 1, 12);
  if (!/^\d{1,12}$/.test(personal_number)) throw invalid('מספר אישי: ספרות בלבד, עד 12 ספרות.');
  if (!['M','F'].includes(data.gender)) throw invalid('בחרו מגדר.');
  const enlistment_date = text(data.enlistment_date || '', 'תאריך גיוס', 0, 10);
  if (enlistment_date && (!/^\d{4}-\d{2}-\d{2}$/.test(enlistment_date) || !Number.isFinite(Date.parse(enlistment_date)) || new Date(enlistment_date).toISOString().slice(0,10) !== enlistment_date)) throw invalid('תאריך הגיוס אינו תקין.');
  const pakal = text(data.pakal || '', 'פק״ל', 0, 50);
  return { full_name, personal_number, gender: data.gender, enlistment_date, pakal, contact: data.contact == null ? null : contactData(data.contact) };
}
// Empty team is permitted ONLY for a department-wide group invitation. Review must
// assign each person to one existing active team in that same department.
const scopeSql = (cid, dep, team) => `EXISTS (SELECT 1 FROM rows c JOIN rows d ON d.tbl='Departments'
  WHERE c.tbl='Courses' AND c.id=${cid} AND json_extract(c.json,'$.status')='active'
  AND d.id=${dep} AND json_extract(d.json,'$.course_id')=c.id AND json_extract(d.json,'$.active')=1
  AND EXISTS (SELECT 1 FROM rows t WHERE t.tbl='Teams' AND (${team}='' OR t.id=${team})
    AND json_extract(t.json,'$.course_id')=c.id AND json_extract(t.json,'$.department_id')=d.id AND json_extract(t.json,'$.active')=1))`;
const SCOPE=scopeSql('?1','?2','?3'), openScope=scopeSql('i.course_id','i.department_id','i.team_id');
const intGuard = cond => 'SELECT CASE WHEN ' + cond + ' THEN 1 ELSE abs(-9223372036854775808) END';
const noToken = r => ({id:r.id, courseId:r.course_id, departmentId:r.department_id, teamId:r.team_id, state:r.state, expiresAt:r.expires_at, createdAt:r.created_at, submittedAt:r.submitted_at, reviewedAt:r.reviewed_at, soldierId:r.soldier_id,kind:r.kind || 'personal'});
const enc = new TextEncoder(), dec = new TextDecoder();
const decode = async (auth,r) => JSON.parse(dec.decode(await open(auth.pepper,'intake-v1|'+r.id,r.payload_box)));

// Group invitations are capabilities to submit only. Keep the invitation open and write a
// separate canonical review request per claimed identity; no public lookup of identities.
// A keyed hash (not a raw personal number) blocks retries and duplicates in the same group;
// only admin review can establish actual eligibility. Repeated claims never change the original.
async function submitGroup(db, auth, ip, path, body, now, hash) {
  const group = await db.prepare("SELECT i.*, " + openScope + " AS scope_ok FROM intake_groups i WHERE i.token_hash=?1").bind(hash).first();
  if (!group || group.state !== 'open' || group.expires_at <= now || !group.scope_ok) { await auth.rate(ip,'intake',30); throw BAD(); }
  // One shared network may serve the entire group: keep a bounded group budget,
  // while preserving the tighter legacy/invalid-token limit. No token or identity in rate keys.
  await auth.rate(group.id,'intake-group-link',240);
  if (path === '/intake/check') return {};
  if (body.synthetic !== true) throw invalid('יש לאשר שימוש בנתונים סינתטיים בלבד.');
  const data = cleanIntake(body.data); if(!data.contact)throw invalid('יש למלא שם ומספר טלפון של איש קשר לחירום.'); const payload = JSON.stringify(data);
  const identity = await hmacHex(auth.pepper, 'intake-group-identity-v1|'+group.id+'|'+data.personal_number);
  const prior = () => db.prepare('SELECT 1 AS present FROM intake_group_claims WHERE group_id=?1 AND identity_hash=?2').bind(group.id,identity).first();
  // Same externally visible response on a duplicate; prevents a bearer from discovering
  // whether a particular identity already submitted. Existing request remains immutable.
  if (await prior()) return {submitted:true};
  const request = crypto.randomUUID();
  const lockedHash = await sha256Hex('intake-group-request-v1|'+request+'|'+randToken(32));
  const box = await seal(auth.pepper,'intake-v1|'+request,enc.encode(payload));
  const receipt = await hmacHex(auth.pepper,'intake-receipt-v1|'+request+'|'+payload);
  try {
    await db.batch([
      db.prepare(intGuard("EXISTS (SELECT 1 FROM intake_groups i WHERE i.id=?1 AND i.state='open' AND i.expires_at>?2 AND "+openScope+")")).bind(group.id,now),
      db.prepare(intGuard("NOT EXISTS (SELECT 1 FROM intake_group_claims WHERE group_id=?1 AND identity_hash=?2)")).bind(group.id,identity),
      db.prepare(intGuard("(SELECT COUNT(*) FROM intake WHERE course_id=?1 AND state='pending') < 100")).bind(group.course_id),
      db.prepare("INSERT INTO intake (id,token_hash,course_id,department_id,team_id,state,expires_at,created_at,created_by,submitted_at,payload_box,receipt_hash) VALUES (?1,?2,?3,?4,?5,'pending',?6,?7,?8,?7,?9,?10)").bind(request,lockedHash,group.course_id,group.department_id,group.team_id,group.expires_at,now,group.created_by,box,receipt),
      db.prepare("INSERT INTO intake_group_claims(group_id,identity_hash,request_id) VALUES (?1,?2,?3)").bind(group.id,identity,request),
      auth.audit('intake_submit',{request,group:group.id})
    ]);
  } catch(e) {
    if (!isConflict(e)) throw e;
    if (await prior()) return {submitted:true};
    const fresh = await db.prepare("SELECT i.state,i.expires_at,"+openScope+" AS scope_ok FROM intake_groups i WHERE i.id=?1").bind(group.id).first();
    if (!fresh || fresh.state !== 'open' || fresh.expires_at <= now || !fresh.scope_ok) throw BAD();
    throw new AuthError('BUSY','לא ניתן לקבל בקשה נוספת כרגע. פנו למנהל.');
  }
  return {submitted:true};
}

export async function publicIntake(db, auth, ip, path, body, now) {
  await auth.rate(ip, 'intake-all', 240);
  keys(body, path === '/intake/check' ? ['token'] : ['token','synthetic','data']);
  let h; try { h=await tokenHash(body.token); } catch(e) { await auth.rate(ip,'intake',30); throw e; }
  const row = await db.prepare("SELECT i.id,i.state,i.expires_at,i.receipt_hash, " + openScope + " AS scope_ok FROM intake i WHERE i.token_hash=?1").bind(h).first();
  if (!row) return submitGroup(db, auth, ip, path, body, now, h);
  await auth.rate(ip, 'intake', 30);
  if (path === '/intake/check') {
    if (row.state !== 'open' || row.expires_at <= now || !row.scope_ok) throw BAD();
    return {};
  }
  if (body.synthetic !== true) throw invalid('יש לאשר שימוש בנתונים סינתטיים בלבד.');
  const data = cleanIntake(body.data);
  const payload = JSON.stringify(data), receipt = await hmacHex(auth.pepper,'intake-receipt-v1|'+row.id+'|'+payload);
  // Same submission can recover a lost response while pending; different data never replaces it.
  if (row.state === 'pending' && row.receipt_hash === receipt) return { submitted: true };
  if (row.state !== 'open' || row.expires_at <= now || !row.scope_ok) throw BAD();
  const boxed = await seal(auth.pepper,'intake-v1|'+row.id,enc.encode(payload));
  try {
    await db.batch([
      db.prepare(intGuard("EXISTS (SELECT 1 FROM intake i WHERE i.id=?1 AND i.state='open' AND i.expires_at>?2 AND "+openScope+")")).bind(row.id,now),
      db.prepare("UPDATE intake SET state='pending',submitted_at=?2,payload_box=?3,receipt_hash=?4 WHERE id=?1").bind(row.id,now,boxed,receipt),
      auth.audit('intake_submit',{request:row.id})
    ]);
  } catch(e) {
    if (!isConflict(e)) throw e;
    const raced = await db.prepare('SELECT state,receipt_hash FROM intake WHERE id=?1').bind(row.id).first();
    if (raced && raced.state === 'pending' && raced.receipt_hash === receipt) return {submitted:true};
    throw BAD();
  }
  return { submitted:true };
}
export async function adminIntake(db, auth, ctx, path, body, url, now) {
  needAdmin(ctx);
  if (path === '/admin/intake/list') {
    const cid = id(url.searchParams.get('courseId'));
    const offset=Number(url.searchParams.get('offset') || 0); if(!Number.isInteger(offset)||offset<0||offset>1000) throw invalid('עמוד לא תקין.');
    const rows = (await db.prepare("SELECT * FROM (SELECT id,course_id,department_id,team_id,state,expires_at,created_at,submitted_at,reviewed_at,soldier_id,payload_box,'personal' AS kind FROM intake WHERE course_id=?1 AND (state='pending' OR (state='open' AND expires_at>?2)) UNION ALL SELECT id,course_id,department_id,team_id,state,expires_at,created_at,NULL,reviewed_at,NULL,NULL,'group' AS kind FROM intake_groups WHERE course_id=?1 AND state='open' AND expires_at>?2) ORDER BY CASE WHEN state='pending' THEN 0 ELSE 1 END,created_at DESC,id LIMIT 11 OFFSET ?3").bind(cid,now,offset).all()).results;
    const items = [];
    for (const r of rows.slice(0,10)) { const item = noToken(r); if(r.state==='pending') item.name = (await decode(auth,r)).full_name; items.push(item); }
    return {items,hasMore:rows.length>10};
  }
  if (path === '/admin/intake/detail') {
    const cid=id(url.searchParams.get('courseId')), req=id(url.searchParams.get('id'));
    const r=await db.prepare("SELECT * FROM intake WHERE id=?1 AND course_id=?2 AND state='pending'").bind(req,cid).first();
    if(!r)throw new AuthError('NOT_FOUND','הבקשה אינה ממתינה לאישור.');
    await auth.audit('intake_review_view',{request:req,by:ctx.userId}).run();
    return {item:{...noToken(r),data:await decode(auth,r)}};
  }
  if (path === '/admin/intake/create') {
    keys(body,['courseId','departmentId','teamId','days','mode']); const cid=id(body.courseId), dep=id(body.departmentId);
    if(body.mode!==undefined && body.mode!=='group' && body.mode!=='personal') throw invalid('סוג הקישור אינו תקין.');
    const group=body.mode==='group', team=group && (body.teamId===undefined || body.teamId==='') ? '' : id(body.teamId);
    if (![1,3,7].includes(body.days)) throw invalid('תוקף מותר: יום, 3 או 7 ימים.');
    const t = randToken(32), h = await tokenHash(t), req = crypto.randomUUID(), exp=now+body.days*86400000;
    try {
      await db.batch([
        db.prepare(intGuard(SCOPE)).bind(cid,dep,team),
        db.prepare(intGuard("((SELECT COUNT(*) FROM intake WHERE course_id=?1 AND (state='pending' OR (state='open' AND expires_at>?2)))+(SELECT COUNT(*) FROM intake_groups WHERE course_id=?1 AND state='open' AND expires_at>?2)) < 100")).bind(cid,now),
        db.prepare((group ? "INSERT INTO intake_groups" : "INSERT INTO intake")+" (id,token_hash,course_id,department_id,team_id,state,expires_at,created_at,created_by) VALUES (?1,?2,?3,?4,?5,'open',?6,?7,?8)").bind(req,h,cid,dep,team,exp,now,ctx.userId),
        auth.audit('intake_issue',{request:req,by:ctx.userId,kind:group?'group':'personal'})
      ]);
    } catch(e) { if(isConflict(e)) throw new AuthError('CONFLICT','המסגרת אינה פעילה או שהגעתם למכסת הקישורים הפתוחים.'); throw e; }
    return {id:req,token:t,expiresAt:exp,kind:group?'group':'personal'};
  }
  keys(body,path==='/admin/intake/approve'?['id','courseId','teamId']:['id','courseId']); const req=id(body.id), cid=id(body.courseId);
  const r=await db.prepare('SELECT * FROM intake WHERE id=?1 AND course_id=?2').bind(req,cid).first();
  if (!r) {
    if(path !== '/admin/intake/revoke') throw new AuthError('NOT_FOUND','בקשת הקליטה לא נמצאה.');
    const group=await db.prepare('SELECT state FROM intake_groups WHERE id=?1 AND course_id=?2').bind(req,cid).first();
    if(!group) throw new AuthError('NOT_FOUND','בקשת הקליטה לא נמצאה.');
    if(group.state!=='open') throw new AuthError('CONFLICT','מצב הקישור השתנה. רעננו את המסך.');
    try { await db.batch([
      db.prepare(intGuard("EXISTS (SELECT 1 FROM intake_groups WHERE id=?1 AND course_id=?2 AND state='open')")).bind(req,cid),
      db.prepare("UPDATE intake_groups SET state='revoked',reviewed_at=?2,reviewed_by=?3 WHERE id=?1").bind(req,now,ctx.userId),
      auth.audit('intake_revoked',{request:req,by:ctx.userId,kind:'group'})
    ]); } catch(e) { if(isConflict(e)) throw new AuthError('CONFLICT','מצב הקישור השתנה. רעננו את המסך.'); throw e; }
    return {state:'revoked'};
  }
  if(path==='/admin/intake/revoke' || path==='/admin/intake/reject') {
    const from=path.endsWith('/revoke')?'open':'pending', to=from==='open'?'revoked':'rejected';
    if(r.state!==from) throw new AuthError('CONFLICT','מצב הבקשה השתנה. רעננו את המסך.');
    try { await db.batch([
      db.prepare(intGuard('EXISTS (SELECT 1 FROM intake WHERE id=?1 AND state=?2)')).bind(req,from),
      db.prepare("UPDATE intake SET state=?2,reviewed_at=?3,reviewed_by=?4,payload_box=NULL,receipt_hash=NULL WHERE id=?1").bind(req,to,now,ctx.userId),
      auth.audit('intake_'+to,{request:req,by:ctx.userId})
    ]); }catch(e){if(isConflict(e)) throw new AuthError('CONFLICT','מצב הבקשה השתנה. רעננו את המסך.');throw e;}
    return {state:to};
  }
  if(path!=='/admin/intake/approve') throw new AuthError('NOT_FOUND','לא נמצא.');
  if(r.state==='approved') return {state:'approved',soldierId:r.soldier_id};
  if(r.state!=='pending') throw new AuthError('CONFLICT','הבקשה אינה ממתינה לאישור.');
  const team=r.team_id || id(body.teamId);
  if(r.team_id && body.teamId!==undefined && body.teamId!==r.team_id) throw invalid('אין לשנות את צוות הקישור באישור.');
  const data=await decode(auth,r), contact=data.contact; delete data.contact;
  const ident={userId:ctx.userId,role:'admin',name:ctx.name,courseIds:ctx.courseIds}, em=await engineEmail(ctx.userId);
  const base=['Courses','Departments','Teams','Soldiers','Qualifications','QualificationAssignments','SoldierPersonalDetails'];
  const result=await transaction(db,'intake.approve',base,()=>{
    const created=callEngine(ident,em,'soldiers.create',{courseId:cid,data:{...data,department_id:r.department_id,team_id:team}});
    if(!created.ok) return {out:created,abort:true};
    const sid=created.data.id;
    if(contact){const er=callEngine(ident,em,'emergency.set',{courseId:cid,soldierId:sid,contact});if(!er.ok)return {out:er,abort:true};}
    return {out:{ok:true,state:'approved',soldierId:sid},extra:d=>[
      d.prepare(intGuard("EXISTS (SELECT 1 FROM intake WHERE id=?1 AND course_id=?2 AND state='pending')")).bind(req,cid),
      d.prepare("UPDATE intake SET state='approved',reviewed_at=?2,reviewed_by=?3,soldier_id=?4,team_id=?5,payload_box=NULL,receipt_hash=NULL WHERE id=?1").bind(req,now,ctx.userId,sid,team),
      auth.audit('intake_approved',{request:req,by:ctx.userId,soldier:sid})
    ]};
  });
  if(!result.out.ok) {
    // A simultaneous approval may have committed before the canonical duplicate check.
    const latest=await db.prepare('SELECT state,soldier_id FROM intake WHERE id=?1').bind(req).first();
    if(latest?.state==='approved')return {state:'approved',soldierId:latest.soldier_id};
    throw new AuthError(result.out.code, result.out.message || 'לא ניתן לאשר את הבקשה.');
  }
  return result.out;
}
