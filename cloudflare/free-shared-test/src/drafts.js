// Authenticated, encrypted personal work-in-progress; never participates in canonical
// results, cards or group analytics. Synthetic TEST only, one active draft per generic domain or authorized marksmanship event.
import { AuthError } from './auth.js';
import { transaction, callEngine, engineEmail, entryFormScopes } from './host.js';
import { guardStatement, isConflict } from './store.js';
import { seal, open, randToken } from './util.js';
const TTL=24*60*60*1000;
const DOMAINS=new Set(['nav','fitness','maslul-fitness','exams','readiness']);
const FORM_DOMAINS=new Set(['attendance/new','marches/new']);
const PERSONAL_FIELDS={
  'maslul-fitness/personal':['test_date','duration','score','notes'],
  'fitness/personal':['test_type_id','test_date','pullups','parallel_bars','trap_bar','run150x2','run3km','notes'],
  'nav/personal':['navigation_type_id','test_date','distance_km','plan_score','debrief_score','points_completed','points_total','notes'],
  'exams/personal':['exam_id','attempt','attempt_date','score'],
  'readiness/personal':['status','restrictions','start_date','next_review_date']
};
const object=x=>x && typeof x==='object' && !Array.isArray(x);
const invalid=()=>new AuthError('INVALID','טיוטה לא תקינה.');
const conflict=()=>new AuthError('CONFLICT','הטיוטה השתנתה בינתיים. פתחו מחדש את המסך, ללא דריסה.');
const fieldMap=(v,max)=>object(v)&&Object.keys(v).length<=20&&Object.entries(v).every(([k,x])=>/^[a-z][a-z0-9_]{0,49}$/.test(k)&&typeof x==='string'&&x.length<=max);
function validate(data,maxVal=300){
  if(!object(data)||Object.keys(data).some(k=>!['shared','rows','reason'].includes(k))||!fieldMap(data.shared,100)||typeof data.reason!=='string'||data.reason.length>300||!Array.isArray(data.rows)||data.rows.length>1000)throw invalid();
  const seen=new Set();
  for(const r of data.rows){
    if(!object(r)||Object.keys(r).some(k=>!['id','base','vals'].includes(k))||typeof r.id!=='string'||!r.id||r.id.length>100||seen.has(r.id)||typeof r.base!=='string'||r.base.length>200||!fieldMap(r.vals,maxVal))throw invalid();
    seen.add(r.id);
  }
  if(JSON.stringify(data).length>100000)throw invalid();
  return data;
}
// New attendance/march draft represents the WHOLE reviewed roster (default present), not
// only the marked exceptions. If roster or assignment changes, do not restore silently.
function formValid(d,dom,scopes,roster){
  const common=['request_id','scope_type','scope_id','confirmed'];
  const fields=dom==='attendance/new'?['event_date','activity_type_id']:['march_date','location','km_no_stretcher','km_stretcher'];
  if(Object.keys(d.shared).some(k=>!common.includes(k)&&!fields.includes(k))||!common.every(k=>typeof d.shared[k]==='string')||!/^r[A-Za-z0-9_-]{8,63}$/.test(d.shared.request_id)||!['0','1'].includes(d.shared.confirmed)||d.reason!=='')return false;
  const {scope_type:t,scope_id:k}=d.shared;if(!scopes.includes(t+':'+k))return false;
  const ids=new Set(roster.filter(s=>s.active&&s.record_status!=='cancelled'&&(t==='course'||t==='department'&&s.department_id===k||t==='team'&&s.team_id===k)).map(s=>s.id));
  return d.rows.length===ids.size&&d.rows.every(r=>ids.has(r.id)&&r.base===''&&Object.keys(r.vals).length===1&&['0','1'].includes(r.vals.absent));
}
// Qualification drafts are keyed to an actual active definition, with each selected
// soldier bound to their authorized live assignment. The saved base is NOT rebased
// to a newer timestamp: the final canonical update must enforce optimistic concurrency.
function qualValid(d,qid,assignments){
  const keys=['qualification_id','status','completion_date','confirmed'];
  if(Object.keys(d.shared).length!==keys.length||!keys.every(k=>typeof d.shared[k]==='string')||d.shared.qualification_id!==qid||!['pending','in_progress','completed'].includes(d.shared.status)||!['0','1'].includes(d.shared.confirmed)||!(d.shared.completion_date===''||/^\d{4}-\d{2}-\d{2}$/.test(d.shared.completion_date)))return false;
  if(d.shared.confirmed==='1'&&(!d.rows.length||d.shared.status==='completed'&&!d.shared.completion_date))return false;
  const bySoldier=new Map(assignments.filter(a=>!a.excluded&&a.record_status==='active').map(a=>[a.soldier_id,a]));
  return d.rows.every(r=>{const a=bySoldier.get(r.id);return a&&r.base.length>0&&Object.keys(r.vals).length===3&&r.vals.assignment_id===a.id&&['pending','in_progress','completed'].includes(r.vals.prior_status)&&typeof r.vals.prior_date==='string';});
}
// One personal result draft is bound to exactly one active, scoped soldier. No draft
// field can broaden the canonical result schema or bypass final validation/scoring.
function personalValid(d,dom){
  const fields=PERSONAL_FIELDS[dom];
  return Object.keys(d.shared).length===2&&typeof d.shared.request_id==='string'&&/^r[A-Za-z0-9_-]{8,63}$/.test(d.shared.request_id)&&['0','1'].includes(d.shared.confirmed)&&d.reason===''&&d.rows.length===1&&d.rows[0].base===''&&Object.entries(d.rows[0].vals).every(([k,v])=>fields.includes(k)&&v.length<=(k==='notes'?1000:300));
}
export async function entryDraft(db,auth,ctx,body,path,now) {
  if(!['admin','commander','user'].includes(ctx.role))throw new AuthError('FORBIDDEN','חשבון צפייה בלבד.');
  const cid=body.courseId, dom=body.domain;
  const form=FORM_DOMAINS.has(dom),personal=typeof dom==='string'&&Object.prototype.hasOwnProperty.call(PERSONAL_FIELDS,dom);
  const qual=typeof dom==='string'&&/^qual\/([A-Za-z0-9_-]{1,100})$/.exec(dom);
  const event=typeof dom==='string'&&/^mk\/([A-Za-z0-9_-]{1,100})$/.exec(dom);
  if(typeof cid!=='string'||!cid||cid.length>100||(!DOMAINS.has(dom)&&!event&&!form&&!qual&&!personal))throw invalid();
  if(ctx.role!=='admin'&&!ctx.courseIds.includes(cid))throw new AuthError('FORBIDDEN','אין הרשאה לקורס.');
  const mode=path.slice('/api/draft/'.length), expected=body.revision;
  if(mode!=='load'&&!(expected===''||typeof expected==='string'&&/^[A-Za-z0-9_-]{22}$/.test(expected)))throw invalid();
  if(Object.keys(body).some(k=>!['courseId','domain',...(mode==='load'?[]:['revision']),...(mode==='save'?['draft']:[])].includes(k)))throw invalid();
  const ident={userId:ctx.userId,role:ctx.role==='admin'?'admin':'commander',name:ctx.name,courseIds:ctx.courseIds};
  const em=await engineEmail(ctx.userId);
  // Ask the SAME engine and scope rules as the actual entry screens.
  const {out,versions}=await transaction(db,'entryDraft.scope',['Courses','Soldiers','CommanderAssignments','Departments','Teams',...(event?['MarksmanshipEvents']:[]),...(qual?['Qualifications','QualificationAssignments']:[])],()=>{
    const courses=callEngine(ident,em,'courses.list',{}), s=callEngine(ident,em,'soldiers.list',{courseId:cid,opts:{}});
    const events=event?callEngine(ident,em,'mk.list',{courseId:cid,opts:{events:true}}):null;
    const scopes=form?entryFormScopes(ident,em,cid):[];
    const qs=qual?callEngine(ident,em,'qual.list',{courseId:cid}):null, qa=qual?callEngine(ident,em,'qual.assignments',{courseId:cid,opts:{qualificationId:qual[1]}}):null;
    return {out:{active:courses.ok&&courses.data.some(c=>c.id===cid&&c.status==='active'),s,scopes,qualAllowed:!qual||!!(qs.ok&&qs.data.some(q=>q.id===qual[1]&&q.active)&&qa.ok),assignments:qa&&qa.ok?qa.data:[],eventAllowed:!event||!!(events.ok&&events.data.some(e=>e.id===event[1]))}};
  },{readOnly:true});
  if(!out.active||!out.s.ok||!out.eventAllowed||!out.qualAllowed)throw new AuthError('FORBIDDEN','אין הרשאת הזנה בקורס.');
  const allowed=new Set(out.s.data.filter(s=>s.active&&s.record_status!=='cancelled').map(s=>s.id));
  if(!allowed.size&&ctx.role!=='admin')throw new AuthError('FORBIDDEN','אין חניכים פעילים בהיקף ההרשאה.');
  const args=[ctx.userId,cid,dom], aad='entry-draft-v1|'+JSON.stringify(args);
  const current=db.prepare('SELECT revision,box,expires_at FROM entry_drafts WHERE user_id=?1 AND course_id=?2 AND domain=?3 AND expires_at>?4').bind(...args,now);
  // Scope version and active session must still match at the actual database operation.
  const session=db.prepare("SELECT CASE WHEN EXISTS (SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.h=?1 AND s.user_id=?2 AND s.revoked=0 AND u.active=1 AND u.status='active' AND u.role=?3) THEN 1 ELSE abs(-9223372036854775808) END").bind(ctx.sid,ctx.userId,ctx.role);
  const guard=guardStatement(db,versions);
  const decode=async r=>JSON.parse(new TextDecoder().decode(await open(auth.pepper,aad,r.box)));
  try{
    if(mode==='load'){
      const [, ,result]=await db.batch([session,guard,current]);
      const r=result.results[0];if(!r)return {revision:'',draft:null};
      const d=await decode(r);
      if(d.rows.some(x=>!allowed.has(x.id))||form&&!formValid(d,dom,out.scopes,out.s.data)||qual&&!qualValid(d,qual[1],out.assignments)||personal&&!personalValid(d,dom))return {revision:r.revision,draft:null,scopeChanged:true,...(form||qual||personal?{confirmationPending:d.shared.confirmed==='1'}:{})};
      return {revision:r.revision,draft:d,expiresAt:r.expires_at};
    }
    const cas=db.prepare("SELECT CASE WHEN COALESCE((SELECT revision FROM entry_drafts WHERE user_id=?1 AND course_id=?2 AND domain=?3 AND expires_at>?4),'')=?5 THEN 1 ELSE abs(-9223372036854775808) END").bind(...args,now,expected);
    if(mode==='clear'){
      await db.batch([session,guard,cas,db.prepare('DELETE FROM entry_drafts WHERE user_id=?1 AND course_id=?2 AND domain=?3').bind(...args)]);
      return {revision:''};
    }
    const d=validate(body.draft,personal?1000:300);
    if(event&&d.shared.event_id!==event[1])throw invalid();
    if(personal&&!personalValid(d,dom))throw invalid();
    if(qual&&!qualValid(d,qual[1],out.assignments))throw new AuthError('FORBIDDEN','שיוכי ההסמכה אינם זמינים בהיקף ההרשאה.');
    if(form&&!formValid(d,dom,out.scopes,out.s.data))throw new AuthError('FORBIDDEN','תחולת הטיוטה או רשימת המשתתפים השתנו. יש לבדוק מחדש.');
    if(d.rows.some(x=>!allowed.has(x.id)))throw new AuthError('FORBIDDEN','טיוטה כוללת חניך מחוץ להיקף ההרשאה.');
    const revision=randToken(16), box=await seal(auth.pepper,aad,new TextEncoder().encode(JSON.stringify(d)));
    await db.batch([session,guard,cas,db.prepare('DELETE FROM entry_drafts WHERE expires_at<=?1').bind(now),
      db.prepare('INSERT INTO entry_drafts(user_id,course_id,domain,revision,box,expires_at) VALUES (?1,?2,?3,?4,?5,?6) ON CONFLICT(user_id,course_id,domain) DO UPDATE SET revision=excluded.revision,box=excluded.box,expires_at=excluded.expires_at').bind(...args,revision,box,now+TTL)]);
    return {revision,expiresAt:now+TTL};
  }catch(e){if(isConflict(e))throw conflict();throw e;}
}
