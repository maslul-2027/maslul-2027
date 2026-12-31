'use strict';
// Full synthetic owner acceptance against the SAME real Worker and D1 as the
// preceding smoke checks. No hosted deployment, account, or real data.
// Course creation, 16 manual cards, and an exam definition are fixture APIs;
// the shared intake, individual approval, account approval/enrolment, entry,
// reload, scoped insights and audited file download are actual browser actions.
const assert=require('assert/strict'), fs=require('fs'), path=require('path'), crypto=require('crypto');

module.exports=async function ownerAcceptance(browser,admin,base,out,helpers){
  const {fill,ready,doLogin,enrollPage,stamp}=helpers;
  const errors=[],contexts=[];
  const page=async label=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'he-IL'});
    contexts.push(ctx);const p=await ctx.newPage();
    p.on('pageerror',e=>errors.push(label+': '+e.message));
    return {ctx,p};
  };
  const api=(p,m,a)=>p.evaluate(([m,a])=>window.appClient.api(m,a),[m,a]);
  const ok=(r,label)=>{assert.ok(r&&r.ok,label+' failed: '+String(r?.code||'unknown'));return r.data;};
  const route=(p,hash)=>p.goto(base+'/#/'+hash);
  const waitText=(p,id,str)=>p.waitForFunction(([id,str])=>document.querySelector(id)?.textContent.includes(str),[id,str],{timeout:30000});
  const rows=async(p,section)=>{await section.locator('summary').click();return section.locator('tbody tr').evaluateAll(els=>els.map(el=>Array.from(el.querySelectorAll('td'),td=>td.textContent)));};
  const exactIds=(actual,expected,label)=>assert.deepEqual(actual.slice().sort(),expected.slice().sort(),label);
  const noPersonal=(txt,roster)=>{for(const s of roster){assert.ok(!txt.includes(s.id),'personal ID in aggregate');assert.ok(!txt.includes(s.full_name),'personal name in aggregate');}};
  const date='2095-05-04',from='2095-05-01',to='2095-05-31';
  let cid;
  try{
    await ready(admin);
    const old=await admin.evaluate(()=>window.__app.state.course.id);
    cid=ok(await api(admin,'courses.create',{name:'קורס קבלה סינתטי '+stamp,start_date:'2027-03-01',structure:'one_department_four'}),'course fixture').id;
    const org=ok(await api(admin,'courses.org',{courseId:cid}),'course structure');
    assert.equal(org.departments.length,1);assert.equal(org.teams.length,4);
    const dep=org.departments[0].id,teams=org.teams;
    assert.ok(teams.every(t=>t.department_id===dep));
    // Refresh real app context, then use the actual course picker rather than
    // changing JS application state by hand.
    await route(admin,'more');await admin.reload();await ready(admin);
    await admin.waitForSelector('#courseSel');
    const oldPicker=await admin.locator('#courseSel').elementHandle();await admin.selectOption('#courseSel',cid);
    await admin.waitForFunction(el=>!el.isConnected,oldPicker);
    await admin.waitForFunction(([cid,dep])=>window.__app?.state.course?.id===cid&&window.__app.state.org?.departments?.[0]?.id===dep,[cid,dep]);
    await route(admin,'soldiers');await admin.getByRole('button',{name:'קליטה בקישור',exact:true}).click();
    await admin.waitForSelector('#intakeIssue');assert.equal(await admin.locator('#intakeDep').count(),0,'single department needs no selector');assert.match(await admin.locator('#intakeTemplateStatus').innerText(),/חסר מקור מאומת/);
    await admin.selectOption('#intakeTeam','');await admin.click('#intakeIssue');
    await admin.waitForSelector('#intakeLink');const link=await admin.locator('#intakeLink').inputValue();assert.ok(link.startsWith(base+'/intake-form.html#')&&link.split('#')[1].length===43);
    const groups=teams.map((team,i)=>({team,name:'חניך קבלה סינתטי '+stamp+' '+(i+1),number:'99301000000'+i,ids:[],cmd:'מפקד קבלה סינתטי '+stamp+' '+(i+1),email:'acceptance-ui-'+stamp+'-'+i+'@example.test',score:70+i}));
    const submit=async(p,name,number)=>{
      await p.goto(link);await p.waitForSelector('#intakeForm:not([hidden])');
      assert.match(await p.locator('#intakeTemplateStatus').innerText(),/חסר מקור מאומת/);
      await p.fill('#inName',name);await p.fill('#inNumber',number);await p.selectOption('#inGender','M');await p.fill('#inContactName','איש קשר סינתטי');await p.fill('#inContactPhone','0000000000');await p.check('#inSynthetic');
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await p.click('#inSubmit');await waitText(p,'#intakeStatus','הבקשה התקבלה לבדיקה');
      assert.equal(new URL(p.url()).hash,'');assert.equal(await p.locator('#intakeForm').count(),0);
    };
    for(let i=0;i<groups.length;i++){
      const g=groups[i],{ctx,p}=await page('applicant-'+i);
      if(i===0)await p.setViewportSize({width:320,height:844});
      await submit(p,g.name,g.number);
      if(i===0)await submit(p,'כפילות סינתטית שלא תישמר',g.number);
      await ctx.close();
    }
    // A pending submission must not create a canonical card.
    assert.deepEqual(ok(await api(admin,'soldiers.list',{courseId:cid}),'before approval'),[]);
    // Leave and re-enter the review route to read all new submissions.
    await route(admin,'soldiers');await route(admin,'intake-admin');await admin.waitForSelector('#intakeIssue');
    for(const g of groups)await admin.locator('#intakeRequests .card',{hasText:g.name}).waitFor();
    assert.equal(await admin.locator('#intakeRequests .card',{hasText:'כפילות סינתטית שלא תישמר'}).count(),0);
    for(const g of groups){
      const card=admin.locator('#intakeRequests .card',{hasText:g.name});
      await card.getByRole('button',{name:'בדיקה ואישור'}).click();
      await admin.waitForSelector('#intakeReviewTeam');
      assert.equal(await admin.locator('dialog[open] input[readonly]').first().inputValue(),g.name);
      await admin.selectOption('#intakeReviewTeam',g.team.id);
      await admin.getByRole('button',{name:'אישור ויצירת כרטיס',exact:true}).click();
      await admin.waitForURL(/#\/soldier\//);
      await admin.waitForFunction(name=>document.querySelector('#view')?.innerText.includes(name),g.name);
      const list=ok(await api(admin,'soldiers.list',{courseId:cid}),'approved card'),matches=list.filter(s=>s.full_name===g.name);
      assert.equal(matches.length,1);assert.equal(matches[0].team_id,g.team.id);assert.equal(matches[0].personal_number,g.number);
      g.ids.push(matches[0].id);
      await route(admin,'intake-admin');await admin.waitForSelector('#intakeIssue');
    }
    // Additional fictional cards are fixture setup, to reach the privacy
    // threshold of five distinct trainees in each assigned team.
    for(let i=0;i<groups.length;i++)for(let j=1;j<=4;j++){
      const g=groups[i],s=ok(await api(admin,'soldiers.create',{courseId:cid,data:{full_name:'חניך עזר סינתטי '+stamp+' '+i+' '+j,personal_number:'9930200000'+i+j,gender:'F',department_id:dep,team_id:g.team.id}}),'manual fixture');g.ids.push(s.id);
    }
    const roster=ok(await api(admin,'soldiers.list',{courseId:cid}),'roster');assert.equal(roster.length,20);
    const exam=ok(await api(admin,'exams.defCreate',{courseId:cid,data:{name:'מבחן קבלה סינתטי '+stamp}}),'exam fixture').id;
    const qualification=ok(await api(admin,'qual.define',{courseId:cid,data:{name:'הסמכה סינתטית לקבלה',completion_terms:'השלמה לצורך בדיקה סינתטית בלבד',scope_type:'course'}}),'qualification fixture').qualification.id;
    const actType=ok(await api(admin,'acttypes.create',{courseId:cid,name:'פעילות סינתטית לקבלה'}),'attendance type fixture').id;
    const participation={scope_type:'course',scope_id:cid,absent:groups.map(g=>({soldier_id:g.ids[0]}))};
    const attendanceEvent=ok(await api(admin,'attendance.create',{courseId:cid,data:{...participation,request_id:'owner-cq-att-'+stamp,event_date:date,activity_type_id:actType}}),'attendance fixture').event.id;
    const marchEvent=ok(await api(admin,'marches.create',{courseId:cid,data:{...participation,request_id:'owner-cq-march-'+stamp,march_date:date,location:'מסע בדיקה סינתטי',km_no_stretcher:1,km_stretcher:0}}),'march fixture').march.id;
    console.log('   OWNER UI: 4 anonymous submissions on one link, duplicate suppressed, 4 individually approved cards, 20 synthetic trainees');
    for(let i=0;i<groups.length;i++){
      const g=groups[i],other=groups[(i+1)%groups.length],{ctx,p}=await page('commander-'+i);
      await p.goto(base+'/');await p.waitForSelector('#auth');await p.click('#auTab_register');
      await fill(p,'#auName',g.cmd);await fill(p,'#auEmail',g.email);await p.click('#auGo');await p.waitForSelector('#auMsg.msg.ok');
      await route(admin,'d/access');const pending=admin.locator('#view .card',{hasText:g.cmd});
      await pending.first().click();await admin.waitForSelector('#acRole');
      await admin.selectOption('#acRole','commander');await admin.selectOption('#acCourse',cid);await admin.selectOption('#acScope','team');
      await admin.waitForFunction(tid=>Array.from(document.querySelectorAll('#acUnit option')).some(x=>x.value===tid),g.team.id);
      await admin.selectOption('#acUnit',g.team.id);await admin.getByRole('button',{name:'אישור',exact:true}).click();await admin.waitForSelector('#enrLink');
      const enr=await admin.locator('#enrLink').inputValue();assert.ok(enr.startsWith(base+'/#enroll='));
      const dialog=admin.locator('dialog[open]').filter({has:admin.locator('#enrLink')});
      assert.match(await dialog.innerText(),/PIN/);assert.doesNotMatch(await dialog.innerText(),/אפליקציית אימות/);
      await dialog.getByRole('button',{name:'ביטול',exact:true}).click();await dialog.waitFor({state:'hidden'});
      // Leave the approvals route so the next independently registered
      // applicant is fetched from the server (no stale same-hash view).
      await route(admin,'home');
      await p.goto(enr);const e=await enrollPage(p);await fill(p,'#enPin',e.acc);await fill(p,'#enPin2',e.acc);await p.click('#enGo');await p.waitForSelector('#enLogin');
      await doLogin(p,g.email,e.acc,e.sec);await ready(p);
      assert.equal(await p.evaluate(()=>window.__app.state.course.id),cid);
      assert.deepEqual(ok(await api(p,'courses.list',{}),'own course').map(c=>c.id),[cid]);
      await route(p,'soldiers');await p.waitForFunction(()=>document.querySelectorAll('#people .srow').length===20);
      assert.equal(await p.locator('#people .srow[data-assigned=true]').count(),5);assert.equal(await p.locator('#people .srow').first().getAttribute('data-assigned'),'true');
      await p.click('#directoryMine');assert.equal(await p.locator('#people .srow').count(),5);
      await p.click('#directoryAll');await p.locator('#people .srow[data-assigned=false]').first().click();await p.waitForSelector('#directoryReadOnly');
      assert.equal(await p.locator('#priv,#emBox,#progBox').count(),0);
      exactIds(ok(await api(p,'soldiers.list',{courseId:cid}),'scoped soldiers').map(s=>s.id),g.ids,'scope');
      assert.equal((await api(p,'soldiers.card',{id:other.ids[0]})).ok,false,'full foreign card denied');
      assert.equal((await api(p,'reports.preview',{courseId:old,spec:{from,to,by:'team',periodic:true}})).ok,false,'foreign course denied');
      assert.equal((await api(p,'exams.attempt',{courseId:cid,data:{request_id:'owner-ui-denied-'+stamp+'-'+i,exam_id:exam,soldier_id:other.ids[0],attempt:'A',attempt_date:date,score:99}})).ok,false,'foreign write denied');
      // Use the actual two-step entry hub. Only the authenticated team's five
      // participants may appear; a separate saved draft must survive reload.
      await route(p,'entry');await p.waitForSelector('#ehTypeGroup');
      assert.equal(await p.locator('#eh_exam-g').isVisible(),false);
      if(i===0){
        await p.click('#ehCompletion');
        const cq=p.locator('[data-completion-sid]');
        const queueIds=async()=>cq.evaluateAll(els=>els.map(el=>el.getAttribute('data-completion-sid')));
        await p.waitForFunction(()=>document.querySelectorAll('[data-completion-sid]').length===5);
        exactIds(await queueIds(),g.ids,'fitness completion scope');
        for(const width of [320,390,768]){await p.setViewportSize({width,height:844});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'completion layout '+width);}
        await p.setViewportSize({width:390,height:844});
        await p.click('[data-completion-tab="qual"]');await p.waitForURL(/completion\/qual/);
        await p.waitForFunction(()=>document.querySelectorAll('[data-completion-sid]').length===5);
        exactIds(await queueIds(),g.ids,'qualification completion scope');
        await p.locator('[data-completion-sid="'+g.ids[0]+'"]').getByRole('button',{name:'עדכון הסמכה',exact:true}).click();
        await p.waitForSelector('#qaS');
        const qdlg=p.locator('dialog[open].qa-dialog'), save=qdlg.getByRole('button',{name:'עדכון',exact:true}), evidence=qdlg.locator('#qaEvidence');
        assert.equal(await qdlg.locator('.dlg-head #qeList,.dlg-head #qeDoc').count(),0,'evidence never belongs to sticky header');
        assert.equal(await qdlg.locator('.dlg-body #qaEvidence').count(),1);
        assert.equal(await evidence.getAttribute('open'),null,'optional evidence collapsed on open');
        await evidence.locator('summary').click();await p.waitForFunction(()=>document.querySelector('#qaEvidence')?.open&&document.querySelector('#qeList')?.childElementCount>0&&!document.querySelector('#qeList .skeleton'));
        for(const width of [320,390,768]){
          await p.setViewportSize({width,height:650});
          assert.ok(await qdlg.evaluate(d=>d.scrollWidth<=d.clientWidth+2),'qualification dialog horizontal containment '+width);
          await save.click({trial:true,timeout:6000});
          assert.ok(await qdlg.locator('.dlg-head .dlg-x').isVisible(),'close remains visible');
        }
        await p.setViewportSize({width:320,height:650});
        await evidence.locator('summary').click();
        await p.selectOption('#qaS','completed');await p.fill('#qaC',date);
        await save.click({trial:true,timeout:6000});
        await qdlg.screenshot({path:path.join(out,'owner-qualification-dialog-320.png')});
        await save.click();
        await qdlg.waitFor({state:'hidden'});
        await p.setViewportSize({width:390,height:844});
        await p.waitForFunction(()=>document.querySelectorAll('[data-completion-sid]').length===4);
        exactIds(await queueIds(),g.ids.slice(1),'completed assignment removed');
        const assigned=ok(await api(p,'qual.assignments',{courseId:cid,opts:{qualificationId:qualification}}),'canonical qualification');
        assert.equal(assigned.find(r=>r.soldier_id===g.ids[0]).status,'completed');
        for(const [kind,id] of [['attendance',attendanceEvent],['marches',marchEvent]]){
          await p.click('[data-completion-tab="'+kind+'"]');await p.waitForURL(new RegExp('completion/'+kind));
          await p.waitForFunction(id=>Array.from(document.querySelectorAll('#completionEvent option')).some(x=>x.value===id),id);
          await p.selectOption('#completionEvent',id);await p.waitForFunction(()=>document.querySelectorAll('[data-completion-sid]').length===1);
          exactIds(await queueIds(),[g.ids[0]],kind+' exact scoped absence');
          assert.match(await p.locator('#completionQueue').innerText(),/אינה קביעה שנדרשת השלמה/);
          await p.click('#completionParticipants');await p.waitForSelector('#participantRoster');await p.locator('dialog[open]').getByRole('button',{name:'סגירה',exact:true}).click();
          await p.locator('dialog[open]').waitFor({state:'hidden'});
        }
        await p.screenshot({path:path.join(out,'owner-completion-queue.png')});
        console.log('   OWNER COMPLETION UI: scoped fitness, canonical qualification update/readback, both scoped absence queues, three widths');
        await route(p,'entry');await p.waitForSelector('#ehTypeGroup');
      }
      await p.click('#ehTypeGroup');await p.click('#eh_exam-g');
      await p.waitForFunction(()=>document.querySelectorAll('.be-row').length===5&&document.querySelector('#be_exam_id')&&!document.querySelector('#be_exam_id').disabled);
      exactIds(await p.locator('.be-row').evaluateAll(els=>els.map(el=>el.dataset.sid)),g.ids,'group entry membership');
      await p.selectOption('#be_exam_id',exam);await p.selectOption('#be_attempt','A');await p.fill('#be_attempt_date',date);
      for(const id of g.ids)await p.fill('#be_'+id+'_score',String(g.score));
      await waitText(p,'#beDraftStatus','טיוטה נשמרה בשרת');
      assert.deepEqual(ok(await api(p,'exams.attempts',{courseId:cid,opts:{}}),'pre-confirmation'),[]);
      await p.reload();await waitText(p,'#beDraftStatus','טיוטה שוחזרה');
      assert.equal(await p.inputValue('#be_exam_id'),exam);assert.equal(await p.inputValue('#be_attempt_date'),date);
      for(const id of g.ids)assert.equal(await p.inputValue('#be_'+id+'_score'),String(g.score));
      await p.click('#beSave');await p.waitForSelector('#beResult.msg.ok',{timeout:30000});assert.match(await p.locator('#beResult').innerText(),/נשמרו 5 רשומות ואומתו בשרת/);
      await p.waitForFunction(()=>/טיוטה נסגרה|אין טיוטה פתוחה/.test(document.querySelector('#beDraftStatus')?.textContent||''));
      await p.reload();await p.waitForFunction(()=>document.querySelector('#be_exam_id')&&!document.querySelector('#be_exam_id').disabled);
      await p.selectOption('#be_exam_id',exam);await p.selectOption('#be_attempt','A');await p.waitForFunction(()=>document.querySelectorAll('.be-row.be-saved').length===5);
      for(const id of g.ids)assert.equal(await p.inputValue('#be_'+id+'_score'),String(g.score));
      const saved=ok(await api(p,'exams.attempts',{courseId:cid,opts:{}}),'canonical results');
      exactIds(saved.map(r=>r.soldier_id),g.ids,'canonical result IDs');
      assert.ok(saved.every(r=>r.exam_id===exam&&r.attempt==='A'&&r.attempt_date===date&&Number(r.score)===g.score));
      await route(p,'insight/period');await p.waitForSelector('#periodFrom');await p.fill('#periodFrom',from);await p.fill('#periodTo',to);assert.equal(await p.locator('#periodBy').count(),0,'single-department commander has fixed team comparison');assert.equal(await p.getByText('השוואה לפי צוותים',{exact:true}).count(),1);await p.click('#periodClearAll');await p.check('#period_exams');await p.click('#periodLoad');
      const trend=p.locator('[data-period-trend="exams"]'),cmp=p.locator('[data-period-comparison="exams"]');
      await trend.locator('summary').waitFor();assert.deepEqual(await rows(p,trend),[['2095-05',String(g.score),'5','5']]);
      assert.deepEqual(await rows(p,cmp),[[g.team.name,String(g.score),'5']]);
      noPersonal(await p.locator('#periodResult').innerText(),roster);
      assert.equal(await p.locator('#periodPdf').count(),0);
      assert.equal((await api(p,'reports.exportAuthorize',{courseId:cid,req:{kind:'course',format:'pdf',scope:'period synthetic'}})).ok,false,'commander export denied');
      for(const width of [320,390,768]){await p.setViewportSize({width,height:844});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'commander report layout '+width);}
      await p.setViewportSize({width:390,height:844});await p.screenshot({path:path.join(out,'owner-commander-'+i+'-period.png')});
      console.log('   OWNER UI: commander '+(i+1)+'/4 scoped roster, 5 confirmed results, reload, scoped comparison, foreign write/export denied');
      await ctx.close();
    }
    // The administrator reads the same stored results, through the same
    // report UI, and downloads the actually authorized and audited PDF.
    await route(admin,'insight/period');await admin.waitForSelector('#periodFrom');
    assert.equal(await admin.evaluate(()=>window.__app.state.course.id),cid);
    await admin.fill('#periodFrom',from);await admin.fill('#periodTo',to);assert.equal(await admin.locator('#periodBy').count(),0,'single-department admin has fixed team comparison');assert.equal(await admin.getByText('השוואה לפי צוותים',{exact:true}).count(),1);await admin.click('#periodClearAll');await admin.check('#period_exams');await admin.click('#periodLoad');await admin.waitForSelector('#periodPdf',{timeout:30000});
    const cmp=admin.locator('[data-period-comparison="exams"]'),trend=admin.locator('[data-period-trend="exams"]');
    assert.deepEqual((await rows(admin,cmp)).sort(),groups.map(g=>[g.team.name,String(g.score),'5']).sort());
    assert.deepEqual(await rows(admin,trend),[['2095-05','71.5','20','20']]);
    noPersonal(await admin.locator('#periodResult').innerText(),roster);
    const all=ok(await api(admin,'exams.attempts',{courseId:cid,opts:{}}),'all canonical results');
    assert.equal(all.length,20);for(const g of groups)assert.ok(all.filter(r=>g.ids.includes(r.soldier_id)).length===5&&all.filter(r=>g.ids.includes(r.soldier_id)).every(r=>Number(r.score)===g.score));
    const dl=admin.waitForEvent('download',{timeout:30000});await admin.click('#periodPdf');const file=await dl;const filename=path.join(out,'owner-acceptance-synthetic.pdf');await file.saveAs(filename);
    const bytes=fs.readFileSync(filename);assert.equal(bytes.subarray(0,5).toString(),'%PDF-');const sha=crypto.createHash('sha256').update(bytes).digest('hex');
    const audit=ok(await api(admin,'audit.list',{courseId:cid}),'audited PDF');assert.ok(audit.some(x=>x.action==='REPORT_EXPORT_COMPLETED'&&JSON.parse(x.after_json).sha256===sha));
    await admin.screenshot({path:path.join(out,'owner-admin-period.png')});
    console.log('   OWNER UI: 20 exact canonical results, four aggregate comparisons, real PDF and matching audit SHA-256');
    assert.deepEqual(errors,[],'new browser contexts page errors');
    // Revoke the disposable group invitation as a last administrative action.
    // Revoke via the visible control, without relying on token data.
    await route(admin,'intake-admin');await admin.waitForSelector('#intakeIssue');
    const revoke=admin.getByRole('button',{name:'ביטול קישור',exact:true});
    await revoke.first().click();await admin.locator('dialog[open]').getByRole('button',{name:'ביטול קישור',exact:true}).click();
    await admin.waitForFunction(()=>!document.querySelector('dialog[open]'));
    const {ctx:closedCtx,p:closedPage}=await page('revoked-intake');await closedPage.goto(link);await closedPage.waitForSelector('#intakeStatus.err');assert.match(await closedPage.locator('#intakeStatus').innerText(),/הקישור אינו תקף/);assert.equal(await closedPage.locator('#intakeForm').isVisible(),false);await closedCtx.close();
    assert.deepEqual(errors,[],'all new contexts page errors');
  }finally{for(const ctx of contexts)await ctx.close().catch(()=>{});}
};
